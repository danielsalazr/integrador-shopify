import { Injectable,OnModuleInit,OnModuleDestroy } from "@nestjs/common";
import { Database } from "../database/database";
import { EkaOrdersService } from "../modules/eka-orders/eka-orders.service";
@Injectable()
export class EkaOrdersWorker implements OnModuleInit,OnModuleDestroy {
  private timer?:NodeJS.Timeout;private busy=false;
  constructor(private readonly db:Database,private readonly eka:EkaOrdersService){}
  onModuleInit(){this.timer=setInterval(()=>void this.pump(),15000);}
  async pump(){
    if(this.busy)return;this.busy=true;let client;let locked=false;
    try {
      client=await this.db.pool.connect();locked=(await client.query("SELECT pg_try_advisory_lock(42103035) AS locked")).rows[0].locked;if(!locked)return;
      const rows=(await client.query(`SELECT k.order_id FROM eka_orders k JOIN delivery_orders o ON o.id=k.order_id JOIN siesa_order_attempts a ON a.id=k.sale_attempt_id
        WHERE (SELECT enabled FROM eka_order_monitor_settings WHERE id=true) AND k.next_check_at<=clock_timestamp()
        AND o.status='in_house' AND o.assigned_seller_id IS NULL AND a.state='accepted' ORDER BY k.next_check_at LIMIT 10`)).rows;
      for(const row of rows)await this.eka.refreshInternal(row.order_id);
    }catch{console.error("Seguimiento EKA pendiente; sin datos personales ni credenciales.");}
    finally{try{if(locked&&client)await client.query("SELECT pg_advisory_unlock(42103035)");}finally{client?.release();this.busy=false;}}
  }
  async onModuleDestroy(){if(this.timer)clearInterval(this.timer);while(this.busy)await new Promise(resolve=>setTimeout(resolve,50));}
}
