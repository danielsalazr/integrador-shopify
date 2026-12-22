import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

@Component({
  selector:'app-order-intake', imports:[DatePipe], changeDetection:ChangeDetectionStrategy.OnPush,
  template:`<section class="panel result"><h2>Recepción automática y recuperación</h2>
    <p>Pedidos de prueba pagados y pendientes de preparación. La consulta recorre todas las páginas accesibles y recupera avisos que no llegaron.</p>
    @if(error()){<p role="alert">{{error()}}</p>}
    @if(data();as value){
      <label><input type="checkbox" [checked]="enabled()" (change)="enabled.set($any($event.target).checked)" /> Activar recepción y asignación automáticas</label>
      <label>Consultar Shopify cada <select [value]="minutes()" (change)="minutes.set(+$any($event.target).value)"><option value="5">5 minutos</option><option value="10">10 minutos</option></select></label>
      <button (click)="save()" [disabled]="busy()">Guardar configuración</button>
      <button (click)="rescan()" [disabled]="busy() || !value.settings?.enabled">Solicitar revisión ahora</button>
      <button (click)="refresh()" [disabled]="busy()">Actualizar seguimiento</button>
      <p>Estado guardado: {{value.settings?.enabled?'Activo':'Pausado'}} · Último recorrido completo: {{(value.settings?.last_success_at|date:'medium':'-0500':'es-CO')||'Pendiente'}}.</p>
      <p>Webhook: {{value.webhookConfigured?'Secreto configurado; verificar suscripción y URL pública en Shopify.':'Pendiente de secreto, URL HTTPS y suscripción. La consulta periódica funciona independientemente.'}}</p>
      @if(value.settings?.last_error){<p role="alert">{{value.settings.last_error}}</p>}
      <p>Sin equivalencias o históricos: pendiente de datos y reintento. Sin candidatos con datos completos: búsqueda hasta dos horas y luego gestión EKA.</p>
      <p>Los históricos siguen siendo los importados por operación. El proceso no actualiza automáticamente ese histórico desde Siesa.</p>
      <ul>@for(count of value.counts;track count.status){<li>{{label(count.status)}}: {{count.count}}</li>}</ul>
      <p><a href="/operations/orders">Ver ofertas y asignaciones</a> · <a href="/operations/eka-orders">Ver gestión EKA</a></p>
      <div class="table-wrap"><table><thead><tr><th>Pedido</th><th>Estado</th><th>Detalle</th><th>Intentos</th><th>Actualizado</th></tr></thead><tbody>
      @for(job of value.jobs;track job.id){<tr><td>{{job.number||job.order_gid}}</td><td>{{label(job.status)}}</td><td>{{job.message}}</td><td>{{job.attempts}}</td><td>{{job.updated_at|date:'medium':'-0500':'es-CO'}}</td></tr>}
      </tbody></table></div><p>Se muestran los últimos 100 registros; los contadores incluyen todos.</p>
    }
  </section>`, styleUrl:'../catalog/catalog.page.scss'
})
export class OrderIntakeComponent {
  private readonly http=inject(HttpClient);
  private readonly base='/api/operations/order-intake';
  readonly data=signal<any>(null); readonly error=signal(''); readonly busy=signal(false);
  readonly enabled=signal(false); readonly minutes=signal(5);
  constructor(){
    void this.refresh(true);
    const timer=setInterval(()=>void this.refresh(),15000);
    inject(DestroyRef).onDestroy(()=>clearInterval(timer));
  }
  private async run(work:()=>Promise<void>){
    if(this.busy())return;this.busy.set(true);
    try{await work();this.error.set('');}catch(error){this.error.set(error instanceof HttpErrorResponse && typeof error.error?.message==='string'?error.error.message:'No se pudo actualizar la recepción de pedidos.');}finally{this.busy.set(false);}
  }
  async refresh(initial=false){await this.run(async()=>{const value:any=await firstValueFrom(this.http.get(this.base));this.data.set(value);if(initial){this.enabled.set(value.settings?.enabled??false);this.minutes.set(value.settings?.interval_minutes??5);}});}
  async save(){await this.run(async()=>{this.data.set(await firstValueFrom(this.http.post(this.base+'/settings',{enabled:this.enabled(),intervalMinutes:this.minutes()})));});}
  async rescan(){await this.run(async()=>{this.data.set(await firstValueFrom(this.http.post(this.base+'/rescan',{})));});}
  label(status:string){return ({queued:'En cola',awaiting_data:'Pendiente de datos',failed:'Error con reintento',routed:'En gestión',ignored:'No elegible'} as Record<string,string>)[status]??status;}
}
