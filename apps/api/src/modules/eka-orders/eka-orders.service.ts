import { BadRequestException,ConflictException,Injectable,NotFoundException } from "@nestjs/common";
import { Database } from "../../database/database";
import { ConektaEkaOrdersClient } from "../../integrations/conekta/conekta-eka-orders.client";
import { requireOperations } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { SiesaOrdersService } from "../siesa-orders/siesa-orders.service";
import { identifyEkaPayload,summarizeEkaOrder } from "./eka-order.policy";

@Injectable()
export class EkaOrdersService {
  constructor(private readonly db:Database,private readonly sales:SiesaOrdersService,private readonly erp:ConektaEkaOrdersClient) {}
  async overview(user:Principal) {
    requireOperations(user);
    const settings=(await this.db.pool.query("SELECT * FROM eka_order_monitor_settings WHERE id=true")).rows[0];
    const orders=(await this.db.pool.query(`SELECT o.id,o.number,o.city,'EKA' AS owner,k.sale_attempt_id,a.state AS export_state,k.snapshot,k.last_attempt_at,k.last_success_at,k.last_error,k.next_check_at
      FROM delivery_orders o LEFT JOIN eka_orders k ON k.order_id=o.id LEFT JOIN siesa_order_attempts a ON a.id=k.sale_attempt_id
      WHERE o.status='in_house' AND o.assigned_seller_id IS NULL ORDER BY o.created_at DESC LIMIT 200`)).rows;
    const availability=(await this.db.pool.query("SELECT warehouse_group FROM inventory_settings WHERE id=true")).rows[0];
    return {settings,orders,warehouse:"104",availabilityGroup:availability.warehouse_group,environment:"QA"};
  }
  async configure(user:Principal,input:{enabled:boolean;intervalMinutes:number;revision:number}) {
    requireOperations(user);
    if (!Number.isInteger(input.intervalMinutes) || input.intervalMinutes<1 || input.intervalMinutes>1440) throw new BadRequestException("Intervalo inválido.");
    if(input.enabled) this.erp.configured();
    await this.db.transaction(async client=>{
      const result=await client.query("UPDATE eka_order_monitor_settings SET enabled=$1,interval_minutes=$2,revision=revision+1,updated_at=clock_timestamp() WHERE id=true AND revision=$3 RETURNING revision",[input.enabled,input.intervalMinutes,input.revision]);
      if(!result.rowCount) throw new ConflictException("La configuración cambió. Recarga antes de guardar.");
      await client.query("INSERT INTO eka_order_audit(actor,event,details) VALUES($1,'monitor_settings_changed',$2)",[user.id,JSON.stringify({enabled:input.enabled,intervalMinutes:input.intervalMinutes,revision:result.rows[0].revision})]);
    });
    return this.overview(user);
  }
  async prepare(user:Principal,id:string,input:unknown) {
    requireOperations(user);
    const payload=await this.db.transaction(async client=>{
      const order=(await client.query("SELECT * FROM delivery_orders WHERE id=$1 FOR UPDATE",[id])).rows[0];
      if(!order || order.status!=="in_house" || order.assigned_seller_id) throw new ConflictException("El pedido debe estar a cargo de EKA.");
      const lines=(await client.query("SELECT reference_key,quantity FROM delivery_order_lines WHERE order_id=$1",[id])).rows;
      try {return identifyEkaPayload(input,order.number,lines);}catch{throw new BadRequestException("El contenido no corresponde al pedido EKA.");}
    });
    // No abrir una transacción anidada en otro cliente del pool. La preparación no escribe en Siesa.
    const attempt=await this.sales.preview(user,`eka:${id}`,payload);
    await this.db.transaction(async client=>{
      const order=(await client.query("SELECT status,assigned_seller_id FROM delivery_orders WHERE id=$1 FOR UPDATE",[id])).rows[0];
      if(!order || order.status!=="in_house" || order.assigned_seller_id) throw new ConflictException("La gestión del pedido cambió; no se creará en Siesa.");
      const previous=(await client.query("SELECT sale_attempt_id FROM eka_orders WHERE order_id=$1",[id])).rows[0];
      if(previous && previous.sale_attempt_id!==attempt.id) throw new ConflictException("El pedido ya está vinculado a otro intento.");
      await client.query("INSERT INTO eka_orders(order_id,sale_attempt_id) VALUES($1,$2) ON CONFLICT(order_id) DO NOTHING",[id,attempt.id]);
      if(!previous) await client.query("INSERT INTO eka_order_audit(order_id,actor,event) VALUES($1,$2,'eka_sale_prepared')",[id,user.id]);
    });
    return this.detail(user,id);
  }
  async detail(user:Principal,id:string) {
    requireOperations(user);
    const row=(await this.db.pool.query(`SELECT o.id,o.number,o.status,'EKA' AS owner,k.sale_attempt_id,a.state AS export_state,a.reference,k.snapshot,k.last_attempt_at,k.last_success_at,k.last_error,k.next_check_at
      FROM delivery_orders o LEFT JOIN eka_orders k ON k.order_id=o.id LEFT JOIN siesa_order_attempts a ON a.id=k.sale_attempt_id
      WHERE o.id=$1 AND o.status='in_house' AND o.assigned_seller_id IS NULL`,[id])).rows[0];
    if(!row)throw new NotFoundException("Pedido EKA no disponible.");
    return row;
  }
  async execute(user:Principal,id:string,reference:string) {
    const order=await this.detail(user,id);
    if(!order.sale_attempt_id)throw new ConflictException("Primero prepara el pedido con el cliente y condiciones Siesa validados.");
    const attempt=await this.sales.execute(user,order.sale_attempt_id,reference);
    if(attempt.state==="accepted")await this.refreshInternal(id,user.id);
    return this.detail(user,id);
  }
  async refresh(user:Principal,id:string) {await this.detail(user,id);await this.refreshInternal(id,user.id);return this.detail(user,id);}
  async refreshInternal(id:string,actor="eka-monitor") {
    const client=await this.db.pool.connect();let locked=false;
    try {
      locked=(await client.query("SELECT pg_try_advisory_lock(hashtext('eka-order-monitor'),hashtext($1)) AS locked",[id])).rows[0].locked;
      if(!locked)return;
      const order=(await client.query(`SELECT k.*,a.reference,a.payload FROM eka_orders k JOIN delivery_orders o ON o.id=k.order_id JOIN siesa_order_attempts a ON a.id=k.sale_attempt_id
        WHERE k.order_id=$1 AND o.status='in_house' AND o.assigned_seller_id IS NULL AND a.state='accepted'`,[id])).rows[0];
      if(!order)return;
      await client.query("UPDATE eka_orders SET last_attempt_at=clock_timestamp(),next_check_at=clock_timestamp()+make_interval(mins=>(SELECT interval_minutes FROM eka_order_monitor_settings WHERE id=true)) WHERE order_id=$1",[id]);
      try {
        const rows=await this.erp.byReference(order.reference);
        const snapshot=summarizeEkaOrder(rows,order.reference,order.payload);
        await this.db.transaction(async tx=>{
          const same=(await tx.query("SELECT snapshot=$2::jsonb AS same FROM eka_orders WHERE order_id=$1 FOR UPDATE",[id,JSON.stringify(snapshot)])).rows[0].same;
          await tx.query("UPDATE eka_orders SET snapshot=$2,last_success_at=clock_timestamp(),last_error='' WHERE order_id=$1",[id,JSON.stringify(snapshot)]);
          if(!same)await tx.query("INSERT INTO eka_order_audit(order_id,actor,event,details) VALUES($1,$2,'erp_progress_observed',$3)",[id,actor,JSON.stringify({state:snapshot.state,document:snapshot.document})]);
        });
      } catch {
        // Una respuesta vacía/error nunca equivale a pedido cancelado, terminado o sin mercancía.
        await client.query("UPDATE eka_orders SET last_error='No se pudo verificar el pedido completo en Siesa QA. Se conserva la última lectura.' WHERE order_id=$1",[id]);
      }
    } finally {
      try {if(locked)await client.query("SELECT pg_advisory_unlock(hashtext('eka-order-monitor'),hashtext($1))",[id]);}
      finally {client.release();}
    }
  }
}
