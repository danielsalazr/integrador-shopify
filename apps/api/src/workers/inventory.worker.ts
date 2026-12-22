import { Injectable,OnModuleInit,OnModuleDestroy } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Database } from '../database/database';
import { InventoryService } from '../modules/inventory/inventory.service';
@Injectable()
export class InventoryWorker implements OnModuleInit,OnModuleDestroy {
  private timer?:NodeJS.Timeout;private busy=false;private initialized=false;
  constructor(private readonly db:Database,private readonly inventory:InventoryService){}
  onModuleInit(){this.timer=setInterval(()=>void this.pump(),3000);}
  async pump(){
    if(this.busy)return;this.busy=true;let client;let locked=false;
    try {
      client=await this.db.pool.connect();locked=(await client.query('SELECT pg_try_advisory_lock(42103016) AS locked')).rows[0].locked;if(!locked)return;
      if(!this.initialized){
        await client.query("UPDATE inventory_entries SET state='uncertain',message='Reinicio durante escritura; conciliar por lectura.' WHERE state='writing'");
        await client.query("UPDATE inventory_runs SET state='uncertain',message='Reinicio durante ejecución; conciliar antes de continuar.' WHERE state='running'");this.initialized=true;
      }
      const active=(await client.query("SELECT id,state FROM inventory_runs WHERE state IN ('queued','running','uncertain') LIMIT 1")).rows[0];
      if(active){if(active.state==='queued')await this.inventory.process(active.id);return;}
      const due=(await client.query("UPDATE inventory_settings SET next_run_at=clock_timestamp()+make_interval(mins=>interval_minutes) WHERE id=true AND enabled AND next_run_at<=clock_timestamp() RETURNING id")).rowCount;
      if(due){
        try{const run=await this.inventory.prepare('inventory-scheduler',randomUUID());if(run.entries.some((row:any)=>row.state==='ready'))await this.inventory.enqueue(run.id,run.shop_domain,'inventory-scheduler');}
        catch{await client.query("INSERT INTO inventory_audit(actor,event) VALUES('inventory-scheduler','capture_or_enqueue_failed')");}
      }
    }catch{console.error('Sincronización de inventario pendiente; sin datos ni credenciales.');}
    finally {try{if(locked && client)await client.query('SELECT pg_advisory_unlock(42103016)');}finally{client?.release();this.busy=false;}}
  }
  async onModuleDestroy(){if(this.timer)clearInterval(this.timer);while(this.busy)await new Promise(resolve=>setTimeout(resolve,50));}
}
