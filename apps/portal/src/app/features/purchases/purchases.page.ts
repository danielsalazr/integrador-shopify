import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

@Component({
  selector: 'app-purchases-page',
  imports: [FormsModule],
  template: `
    <div class="page-heading"><div><p class="eyebrow">OPERACIÓN EKA</p><h1>Compras a sellers</h1></div></div>
    <section class="panel">
      <label for="purchase-discount">Descuento sobre el precio de venta antes de IVA (%)</label>
      <input id="purchase-discount" type="number" min="0" max="100" step="0.01" [(ngModel)]="discount" />
      <label><input type="checkbox" [(ngModel)]="enabled" /> Enviar O.C. al confirmar el despacho</label>
      <p>El porcentaje se conserva en cada compra. Los cambios se aplican a las compras nuevas.</p>
      <button class="primary-button" (click)="save()" [disabled]="busy()">Guardar configuración</button>
      @if(message()){<p role="status">{{message()}}</p>}
    </section>
    <section class="panel result">
      <h2>Entradas desde órdenes de compra</h2>
      <p>Las entradas de prueba se envían por Conecta. Si el resultado es incierto, deben conciliarse en Siesa antes de cualquier reenvío.</p>
      <div class="table-wrap"><table><thead><tr><th>O.C.</th><th>Referencia</th><th>Estado</th><th>Entrada verificada</th></tr></thead>
      <tbody>@for(receipt of receipts();track receipt.id){<tr><td>{{receipt.purchase_document}}</td><td>{{receipt.reference}}</td><td>{{status(receipt.state)}}</td><td>{{receipt.verified_document || 'Pendiente'}}</td></tr>}</tbody></table></div>
    </section>
    <section class="panel result">
      <h2>Compromiso, remisión interna y factura</h2>
      <p>La remisión registra la salida de inventario en Siesa. La factura se vincula a esa remisión.</p>
      <div class="table-wrap"><table><thead><tr><th>Pedido Siesa</th><th>Paso</th><th>Estado</th><th>Documento verificado</th></tr></thead>
      <tbody>@for(step of outbound();track step.id){<tr><td>{{step.order_document}}</td><td>{{stageName(step.stage)}}</td><td>{{status(step.state)}}</td><td>{{step.verified_document || 'Pendiente'}}</td></tr>}</tbody></table></div>
    </section>
    <section class="panel result">
      <h2>Órdenes de compra</h2>
      <button class="secondary-button" (click)="load()" [disabled]="busy()">Actualizar</button>
      <div class="table-wrap"><table><thead><tr><th>Pedido</th><th>Descuento</th><th>Estado</th><th>Documento</th><th>Detalle</th></tr></thead>
      <tbody>@for(job of jobs();track job.id){<tr><td>{{job.number}}</td><td>{{job.discount_bps / 100}}%</td><td>{{status(job.state)}}</td><td>{{job.verified_document || 'Pendiente'}}</td><td>{{job.message}}</td></tr>}</tbody></table></div>
    </section>
  `,
  styleUrl: '../catalog/catalog.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PurchasesPage {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/operations/seller-purchases';
  discount = '30';
  enabled = false;
  readonly jobs = signal<any[]>([]);
  readonly receipts = signal<any[]>([]);
  readonly outbound = signal<any[]>([]);
  readonly busy = signal(false);
  readonly message = signal('');
  constructor() { void this.load(); }
  async load() {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const data: any = await firstValueFrom(this.http.get(this.base));
      this.jobs.set(data.jobs);
      this.discount = String(data.settings.discount_bps / 100);
      this.enabled = data.settings.enabled;
      this.receipts.set(await firstValueFrom(this.http.get<any[]>('/api/operations/purchase-receipts')));
      this.outbound.set(await firstValueFrom(this.http.get<any[]>('/api/operations/siesa-outbound')));
    } catch { this.message.set('No se pudieron consultar las compras.'); }
    finally { this.busy.set(false); }
  }
  async save() {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.http.put(this.base + '/settings', { discountPercent: String(this.discount), enabled: this.enabled }));
      this.message.set('Configuración guardada.');
    } catch { this.message.set('No se pudo guardar. Revisa el porcentaje y la conexión.'); }
    finally { this.busy.set(false); }
  }
  status(value: string) {
    return ({ preview: 'Vista previa', awaiting_source: 'Falta fuente comercial', queued: 'En cola', sending: 'Enviando', submitted: 'Revisar respuesta QA', uncertain: 'Conciliar con Siesa', confirmed: 'Verificada', rejected: 'Rechazada por Siesa' } as Record<string,string>)[value] ?? value;
  }
  stageName(value: string) {
    return ({commitment:'Compromiso',remission:'Remisión interna',invoice:'Factura'} as Record<string,string>)[value] ?? value;
  }
}
