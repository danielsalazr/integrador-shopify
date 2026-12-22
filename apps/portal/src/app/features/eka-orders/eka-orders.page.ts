import { ChangeDetectionStrategy,Component,inject,signal,OnDestroy } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
@Component({
  selector:'app-eka-orders-page',imports:[FormsModule,DatePipe],changeDetection:ChangeDetectionStrategy.OnPush,
  styleUrl:'../catalog/catalog.page.scss',
  template:`
    <div class="page-heading"><div><p class="eyebrow">OPERACIÓN EKA</p><h1>Pedidos gestionados por EKA</h1>
      <p class="subtitle">Disponibilidad {{group()}} · bodegas 001 y 104. Pedido en 104. Seguimiento de Siesa QA.</p></div></div>
    <section class="panel">
      <h2>Consulta del avance</h2>
      <label><input type="checkbox" [(ngModel)]="enabled" /> Consultar Siesa periódicamente</label>
      <label for="eka-interval">Intervalo de consulta en minutos</label>
      <input id="eka-interval" type="number" min="1" max="1440" [(ngModel)]="interval" />
      <button class="primary-button" (click)="save()" [disabled]="busy()">Guardar configuración</button>
      <button class="secondary-button" (click)="load()" [disabled]="busy()">Actualizar panel</button>
      <p>El operador realiza el traslado y compromiso. Aurora gestiona remisión y factura. Este panel consulta su avance.</p>
      @if(message()){<p role="status">{{message()}}</p>}
    </section>
    <section class="panel result"><h2>Pedidos de EKA</h2>
      <div class="table-wrap"><table><thead><tr><th>Pedido</th><th>Pedido Siesa</th><th>Avance</th><th>Última verificación</th><th>Acciones</th></tr></thead><tbody>
      @for(order of orders();track order.id){<tr>
        <td>{{order.number}}<small>{{order.city}}</small></td>
        <td>{{order.snapshot?.document || 'Por crear en Siesa'}}</td>
        <td>{{status(order)}}@if(order.last_error){<p role="status">{{order.last_error}}</p>}</td>
        <td>{{order.last_success_at ? (order.last_success_at | date:'dd/MM/yyyy HH:mm') : 'Sin verificación'}}</td>
        <td><button class="secondary-button" (click)="refresh(order.id)" [disabled]="busy() || order.export_state !== 'accepted'">Consultar Siesa</button>
        <button class="secondary-button" (click)="selected.set(selected()===order.id ? null : order.id)">Ver referencias</button></td>
      </tr>
      @if(selected()===order.id){<tr><td colspan="5">
        @if(order.snapshot){@for(line of order.snapshot.lines;track line.itemId+'-'+line.extension1+'-'+line.extension2){
          <p>Ítem {{line.itemId}} · {{line.extension1}} / {{line.extension2}} · {{line.unit}} · Pedido: {{line.ordered}} · Comprometido: {{line.committed}} · Remisionado: {{line.remitted}} · Facturado: {{line.invoiced}} · Fecha Siesa: {{line.deliveryDate || 'No informada'}}</p>
        }}@else{<p>Se necesita preparar el pedido con el cliente y las condiciones Siesa validados. No se reutilizan datos de otro comprador.</p>}
      </td></tr>}
      }@empty{<tr><td colspan="5">No hay pedidos asumidos por EKA.</td></tr>}
      </tbody></table></div>
    </section>`
})
export class EkaOrdersPage implements OnDestroy {
  private readonly http=inject(HttpClient);private readonly base='/api/operations/eka-orders';
  readonly orders=signal<any[]>([]);readonly group=signal('ECM');readonly busy=signal(false);readonly message=signal('');readonly selected=signal<string|null>(null);
  enabled=false;interval=5;private revision=0;
  private readonly timer=setInterval(()=>{if(!document.hidden&&!this.busy())void this.poll();},15000);
  constructor(){void this.load();}
  ngOnDestroy(){clearInterval(this.timer);}
  private async poll(){try{const data:any=await firstValueFrom(this.http.get(this.base));if(!this.busy()){this.orders.set(data.orders);this.group.set(data.availabilityGroup);}}catch{/* La última lectura visible conserva su fecha; no inventar estados. */}}
  private apply(data:any){this.orders.set(data.orders);this.group.set(data.availabilityGroup);this.enabled=data.settings.enabled;this.interval=data.settings.interval_minutes;this.revision=data.settings.revision;}
  async load(){if(this.busy())return;this.busy.set(true);try{this.apply(await firstValueFrom(this.http.get(this.base)));}catch{this.message.set('No se pudo consultar el panel EKA.');}finally{this.busy.set(false);}}
  async save(){if(this.busy())return;this.busy.set(true);try{this.apply(await firstValueFrom(this.http.put(this.base+'/settings',{enabled:this.enabled,intervalMinutes:Number(this.interval),revision:this.revision})));this.message.set('Configuración del seguimiento guardada.');}catch{this.message.set('No se pudo guardar. Revisa el intervalo o recarga la configuración.');}finally{this.busy.set(false);}}
  async refresh(id:string){if(this.busy())return;this.busy.set(true);try{await firstValueFrom(this.http.post(this.base+'/'+id+'/refresh',{}));this.apply(await firstValueFrom(this.http.get(this.base)));this.message.set('Consulta solicitada. Revisa la última verificación y cualquier aviso del pedido.');}catch{this.message.set('No se pudo verificar el pedido. Se conserva el último estado conocido.');}finally{this.busy.set(false);}}
  status(order:any){if(!order.sale_attempt_id)return 'Pendiente de crear en Siesa';if(order.export_state!=='accepted')return order.export_state==='preview'?'Pedido preparado para crear':'Creación pendiente de conciliación';
    return ({awaiting_commitment:'Pendiente de compromiso',partially_committed:'Compromiso parcial',committed:'Comprometido',partially_remitted:'Remisión parcial',remitted:'Remisionado por operación',partially_invoiced:'Facturación parcial',invoiced:'Facturado',cancelled:'Anulado en Siesa'} as Record<string,string>)[order.snapshot?.state] || 'Pendiente de verificar en Siesa';}
}
