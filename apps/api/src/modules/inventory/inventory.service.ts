import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Database } from '../../database/database';
import { ErpInventoryClient } from '../../integrations/erp-inventory/erp-inventory.client';
import { InventoryRejected, ShopifyInventoryClient } from '../../integrations/shopify/shopify-inventory.client';
import { Principal } from '../auth/auth.types';
import { requireOperations } from '../auth/auth.guard';
import { planInventory } from './inventory.policy';
import { InventorySettingsDto } from './inventory.dto';
@Injectable()
export class InventoryService {
  constructor(private readonly db:Database,private readonly erp:ErpInventoryClient,private readonly shop:ShopifyInventoryClient) {}
  async settings() { return (await this.db.pool.query('SELECT * FROM inventory_settings WHERE id=true')).rows[0]; }
  async overview(user:Principal) {
    requireOperations(user);
    return {settings:await this.settings(),domain:this.shop.catalog.domain(),runs:(await this.db.pool.query('SELECT id,state,message,captured_at,source_rows,warehouses,settings FROM inventory_runs ORDER BY created_at DESC LIMIT 20')).rows};
  }
  async locations(user:Principal) {requireOperations(user);try {return await this.shop.locations();}catch {throw new BadRequestException('No se pudieron consultar las ubicaciones Shopify y sus permisos.');}}
  async configure(user:Principal,input:InventorySettingsDto) {
    requireOperations(user);
    if(input.enabled && (!input.locationId || input.quantityRule==='pending' || !input.undConfirmed)) throw new BadRequestException('Para automatizar confirma cantidad vendible, equivalencia de unidades y ubicación de destino.');
    if(input.locationId && !(await this.shop.locations()).some((row:any)=>row.id===input.locationId)) throw new BadRequestException('La ubicación debe estar activa y atender pedidos online.');
    await this.db.transaction(async client=>{
      await client.query('SELECT id FROM inventory_settings WHERE id=true FOR UPDATE');
      if((await client.query("SELECT 1 FROM inventory_runs WHERE state IN ('queued','running','uncertain')")).rowCount) throw new ConflictException('Hay una sincronización activa o ambigua. Resolverla antes de cambiar la configuración.');
      const result=await client.query('UPDATE inventory_settings SET warehouse_group=$1,location_id=$2,quantity_rule=$3,und_confirmed=$4,missing_as_zero=$8,enabled=$5,interval_minutes=$6,revision=revision+1,next_run_at=clock_timestamp()+make_interval(mins=>$6),updated_at=clock_timestamp() WHERE id=true AND revision=$7 RETURNING revision',[input.warehouseGroup,input.locationId??null,input.quantityRule,input.undConfirmed,input.enabled,input.intervalMinutes,input.revision,input.missingAsZero]);
      if(!result.rowCount) throw new ConflictException('La configuración cambió. Recarga antes de guardarla.');
      await client.query("INSERT INTO inventory_audit(actor,event,details) VALUES($1,'settings_changed',$2)",[user.id,JSON.stringify({revision:result.rows[0].revision,warehouseGroup:input.warehouseGroup,locationId:input.locationId,quantityRule:input.quantityRule,undConfirmed:input.undConfirmed,missingAsZero:input.missingAsZero,enabled:input.enabled})]);
    });
    return this.overview(user);
  }
  async detail(user:Principal,id:string) {requireOperations(user);return this.detailInternal(id);}
  async detailInternal(id:string) {
    const run=(await this.db.pool.query('SELECT * FROM inventory_runs WHERE id=$1',[id])).rows[0];
    if(!run) throw new NotFoundException('Captura de inventario no disponible.');
    return {...run,entries:(await this.db.pool.query('SELECT * FROM inventory_entries WHERE run_id=$1 ORDER BY mapping->>\'sku\'',[id])).rows};
  }
  async preview(user:Principal,registrationId:string) {requireOperations(user);return this.prepare(user.id,registrationId);}
  async prepare(actor:string,registrationId:string) {
    const previous=(await this.db.pool.query('SELECT id FROM inventory_runs WHERE registration_id=$1',[registrationId])).rows[0];
    if(previous) return this.detailInternal(previous.id);
    const settings={...await this.settings(),sourceBaseUrl:this.erp.sourceBaseUrl},domain=this.shop.catalog.domain();
    if(!domain) throw new BadRequestException('Configura la tienda Shopify.');
    const mappings=(await this.db.pool.query('SELECT variants FROM catalog_products WHERE shop_domain=$1',[domain])).rows.flatMap(row=>row.variants);
    if(!mappings.length || mappings.length>500) throw new BadRequestException('El piloto requiere entre 1 y 500 variantes vinculadas, sin recortar capturas.');
    // Leer Shopify antes que ERP: una venta ocurrida durante la captura producirá conflicto CAS.
    const levels=new Map<string,{value?:number;message?:string}>();
    if(settings.location_id) {
      if(!(await this.shop.locations()).some((row:any)=>row.id===settings.location_id)) throw new BadRequestException('La ubicación elegida ya no está disponible.');
      let index=0;
      await Promise.all([0,1,2].map(async()=>{while(index<mappings.length){const mapping=mappings[index++];try{levels.set(mapping.inventoryItemId,{value:await this.shop.level(mapping,settings.location_id)});}catch{levels.set(mapping.inventoryItemId,{message:'No se verificó la variante en la ubicación de destino.'});}}}));
    }
    let snapshot;
    try {snapshot=await this.erp.snapshot(settings.warehouse_group);}catch {throw new BadRequestException('ERP no confirmó la captura completa. Se conserva el inventario Shopify.');}
    const entries=planInventory(mappings,snapshot.rows,settings.quantity_rule,settings.und_confirmed,settings.missing_as_zero);
    const id=await this.db.transaction(async client=>{
      // Evitar dos capturas para el mismo identificador de petición.
      await client.query('SELECT pg_advisory_xact_lock(42103017)');
      const replay=(await client.query('SELECT id FROM inventory_runs WHERE registration_id=$1',[registrationId])).rows[0];if(replay)return replay.id;
      const id=randomUUID();
      const warehouses=[...new Set(snapshot.rows.map((row:any)=>String(row.warehouse??'').trim()).filter(Boolean))];
      await client.query("INSERT INTO inventory_runs(id,registration_id,settings_revision,settings,shop_domain,api_version,captured_at,source_date,source_rows,warehouses,state,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'preview',$11)",[id,registrationId,settings.revision,JSON.stringify(settings),domain,this.shop.catalog.version(),snapshot.capturedAt,snapshot.date,snapshot.rows.length,JSON.stringify(warehouses),actor]);
      for(const entry of entries){
        const level=levels.get(entry.mapping.inventoryItemId);
        const message=!settings.location_id?'Selecciona la ubicación Shopify de destino.':level?.message??entry.message;
        const state=!settings.location_id || level?.value===undefined?'blocked':entry.state;
        await client.query('INSERT INTO inventory_entries(id,run_id,mapping,source,desired,expected,state,message,idempotency_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[randomUUID(),id,JSON.stringify(entry.mapping),JSON.stringify(entry.source),entry.desired,level?.value??null,state,message,randomUUID()]);
      }
      await client.query("INSERT INTO inventory_audit(run_id,actor,event) VALUES($1,$2,'snapshot_created')",[id,actor]);return id;
    });
    return this.detailInternal(id);
  }
  async execute(user:Principal,id:string,domain:string) {requireOperations(user);await this.enqueue(id,domain,user.id);return this.detailInternal(id);}
  async enqueue(id:string,domain:string,actor:string) {
    const shop=await this.shop.catalog.inspect();
    if(domain!==this.shop.catalog.domain() || !shop.development || !shop.canWrite || !shop.canRead) throw new ConflictException('Solo se permite publicar en la tienda de desarrollo verificada.');
    await this.db.transaction(async client=>{
      const settings=(await client.query('SELECT * FROM inventory_settings WHERE id=true FOR UPDATE')).rows[0];
      const run=(await client.query('SELECT * FROM inventory_runs WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(run && ['queued','running','succeeded','partial'].includes(run.state))return;
      if(!run || run.state!=='preview' || run.shop_domain!==domain || run.api_version!==this.shop.catalog.version() || run.settings_revision!==settings.revision || (run.settings?.sourceBaseUrl && run.settings.sourceBaseUrl!==this.erp.sourceBaseUrl) || Date.now()-new Date(run.captured_at).getTime()>300000) throw new ConflictException('Captura vencida o configuración modificada. Prepara otra vista previa.');
      if(!settings.location_id || settings.quantity_rule==='pending' || !settings.und_confirmed) throw new ConflictException('Falta confirmar cantidad vendible, unidades o destino.');
      if(!(await client.query("SELECT 1 FROM inventory_entries WHERE run_id=$1 AND state='ready'",[id])).rowCount) throw new ConflictException('No hay referencias listas para publicar.');
      if((await client.query("SELECT 1 FROM inventory_runs WHERE state IN ('queued','running','uncertain')")).rowCount) throw new ConflictException('Hay un ajuste activo o ambiguo. Conciliar antes de continuar.');
      await client.query("UPDATE inventory_runs SET state='queued',updated_at=clock_timestamp() WHERE id=$1",[id]);
      await client.query("INSERT INTO inventory_audit(run_id,actor,event) VALUES($1,$2,'publication_requested')",[id,actor]);
    });
  }
  async process(id:string) {
    const run=(await this.db.pool.query("UPDATE inventory_runs SET state='running',updated_at=clock_timestamp() WHERE id=$1 AND state='queued' RETURNING *",[id])).rows[0];if(!run)return;
    try {
      const settings=await this.settings(),shop=await this.shop.catalog.inspect();
      if(run.settings_revision!==settings.revision || (run.settings?.sourceBaseUrl && run.settings.sourceBaseUrl!==this.erp.sourceBaseUrl) || run.shop_domain!==this.shop.catalog.domain() || run.api_version!==this.shop.catalog.version() || !shop.development || !shop.canWrite || Date.now()-new Date(run.captured_at).getTime()>300000) throw new InventoryRejected('Captura vencida o destino/configuración modificado.');
      const entries=(await this.db.pool.query("SELECT * FROM inventory_entries WHERE run_id=$1 AND state='ready' ORDER BY id",[id])).rows;
      for(const entry of entries) {
        let attempted=false;
        try {
          if(Date.now()-new Date(run.captured_at).getTime()>300000) throw new InventoryRejected('Captura vencida; generar otra.');
          const current=await this.shop.level(entry.mapping,settings.location_id);
          if(current===entry.desired){await this.entryState(entry.id,'unchanged','Cantidad ya coincide.');continue;}
          if(current!==entry.expected) throw new InventoryRejected('Shopify cambió desde la captura. No se sobrescribió.');
          await this.db.transaction(async client=>{
            await client.query("UPDATE inventory_entries SET state='writing' WHERE id=$1",[entry.id]);
            await client.query("INSERT INTO inventory_audit(run_id,actor,event,details) VALUES($1,'inventory-worker','write_attempt',$2)",[id,JSON.stringify({entryId:entry.id,key:entry.idempotency_key,expected:entry.expected,desired:entry.desired})]);
          });
          attempted=true;
          await this.shop.set(entry.mapping,settings.location_id,entry.desired,entry.expected,entry.idempotency_key,id);
          if(await this.shop.level(entry.mapping,settings.location_id)!==entry.desired) throw new Error();
          await this.entryState(entry.id,'succeeded','Cantidad publicada y verificada.');
        } catch(error) {
          const uncertain=attempted && !(error instanceof InventoryRejected);
          await this.entryState(entry.id,uncertain?'uncertain':'conflict',uncertain?'Resultado ambiguo. Conciliar por lectura antes de continuar.':error instanceof InventoryRejected?error.message:'No se pudo verificar la variante; no se publicó.');
          if(uncertain)break;
        }
      }
      await this.finish(id);
    }catch(error){await this.db.pool.query("UPDATE inventory_runs SET state=CASE WHEN EXISTS(SELECT 1 FROM inventory_entries WHERE run_id=$1 AND state IN ('writing','uncertain')) THEN 'uncertain' ELSE 'failed' END,message=$2,updated_at=clock_timestamp() WHERE id=$1",[id,error instanceof InventoryRejected?error.message:'No se pudo verificar la sincronización; no se reenvía automáticamente.']);}
  }
  private async entryState(id:string,state:string,message:string) {await this.db.pool.query('UPDATE inventory_entries SET state=$2,message=$3 WHERE id=$1',[id,state,message]);}
  private async finish(id:string) {
    const states=(await this.db.pool.query('SELECT state FROM inventory_entries WHERE run_id=$1',[id])).rows.map(row=>row.state);
    const state=states.some(value=>['writing','uncertain'].includes(value))?'uncertain':states.every(value=>['succeeded','unchanged'].includes(value))?'succeeded':'partial';
    await this.db.transaction(async client=>{
      await client.query('UPDATE inventory_runs SET state=$2,updated_at=clock_timestamp() WHERE id=$1',[id,state]);
      await client.query("INSERT INTO inventory_audit(run_id,actor,event) VALUES($1,'inventory-worker',$2)",[id,`publication_${state}`]);
    });
  }
  async reconcile(user:Principal,id:string) {
    requireOperations(user);const run=await this.detailInternal(id);
    if(run.state!=='uncertain' || run.shop_domain!==this.shop.catalog.domain())throw new ConflictException('Captura no conciliable en esta tienda.');
    for(const entry of run.entries.filter((row:any)=>['uncertain','writing'].includes(row.state))){
      try {const current=await this.shop.level(entry.mapping,run.settings.location_id);
        if(current===entry.desired) await this.entryState(entry.id,'succeeded','Cantidad conciliada por lectura; sin reenvío.');
      } catch {/* Conservar incertidumbre cuando no puede verificarse. */}
    }
    // Las referencias pendientes no se reenvían desde una captura antigua.
    if(!(await this.db.pool.query("SELECT 1 FROM inventory_entries WHERE run_id=$1 AND state IN ('uncertain','writing')",[id])).rowCount) await this.db.pool.query("UPDATE inventory_entries SET state='conflict',message='Preparar captura nueva tras la conciliación.' WHERE run_id=$1 AND state='ready'",[id]);
    await this.finish(id);return this.detailInternal(id);
  }
}
