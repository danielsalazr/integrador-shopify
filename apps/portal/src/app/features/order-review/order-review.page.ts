import { OrderIntakeComponent } from './order-intake.component';
import { ChangeDetectionStrategy,Component,inject,signal } from '@angular/core';
import { HttpClient,HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { SellerApi,SellerRecord } from '../../core/sellers/seller.api';
import { SimulationApi } from '../../core/simulation/simulation.api';
@Component({selector:'app-order-review-page',imports:[DatePipe,OrderIntakeComponent],templateUrl:'./order-review.page.html',styleUrl:'../catalog/catalog.page.scss',changeDetection:ChangeDetectionStrategy.OnPush})
export class OrderReviewPage {
  private readonly http=inject(HttpClient);private readonly sellersApi=inject(SellerApi);private readonly histories=inject(SimulationApi);
  private readonly base='/api/operations/shopify-orders';
  readonly overview=signal<any>({snapshots:[],reviews:[]});readonly recent=signal<any[]>([]);readonly snapshot=signal<any>(null);readonly review=signal<any>(null);readonly sellers=signal<SellerRecord[]>([]);readonly selectedSeller=signal('');readonly busy=signal(false);readonly error=signal('');readonly message=signal('');
  constructor(){void this.refresh();}
  private async run(work:()=>Promise<void>){if(this.busy())return;this.busy.set(true);this.error.set('');this.message.set('');try{await work();}catch(error){const message=error instanceof HttpErrorResponse?error.error?.message:null;this.error.set(typeof message==='string'?message:'No se pudo completar la consulta. Revisa conexión y permisos.');}finally{this.busy.set(false);}}
  async refresh(){await this.run(async()=>{this.overview.set(await firstValueFrom(this.http.get(this.base)));this.sellers.set(await this.sellersApi.list());});}
  async load(){await this.run(async()=>{const data:any=await firstValueFrom(this.http.get(`${this.base}/recent`));this.recent.set(data.orders);this.message.set('Pedidos de prueba entre los últimos 20 pedidos accesibles.');});}
  async capture(id:string){await this.run(async()=>{this.snapshot.set(await firstValueFrom(this.http.post(`${this.base}/capture`,{orderId:id})));this.review.set(null);});}
  async openSnapshot(id:string){await this.run(async()=>{this.snapshot.set(await firstValueFrom(this.http.get(`${this.base}/snapshots/${id}`)));this.review.set(null);});}
  async evaluate(){const snapshot=this.snapshot();if(!snapshot)return;await this.run(async()=>{this.review.set(await firstValueFrom(this.http.post(`${this.base}/snapshots/${snapshot.id}/evaluate`,{})));});}
  async startOffer() {
    const id = this.review()?.order?.snapshotId;
    if (!id) return;
    await this.run(async () => {
      const result: any = await firstValueFrom(this.http.post(`${this.base}/snapshots/${id}/start`, {}));
      this.message.set(result.replayed ? 'El pedido ya está en gestión. Consulta Operación → Pedidos.' : 'Búsqueda iniciada. Consulta la oferta en Operación → Pedidos.');
    });
  }
  async openReview(id:string){await this.run(async()=>{this.review.set(await firstValueFrom(this.http.get(`${this.base}/reviews/${id}`)));this.snapshot.set(null);});}
  async upload(event:Event){const input=event.target as HTMLInputElement,file=input.files?.[0],seller=this.selectedSeller();if(!file||!seller)return;await this.run(async()=>{await this.histories.importHistory(seller,file);this.review.set(null);this.message.set('Histórico importado. Ejecuta de nuevo la validación para utilizarlo.');});input.value='';}
  outcome(value:string){return ({candidate:'Coinciden todas las referencias',missing_references:'Referencias faltantes en el histórico',incomplete:'Validación incompleta',matched:'Compra encontrada',missing:'No aparece en esta muestra',unmapped:'Sin equivalencia verificada',no_history:'Sin histórico'} as Record<string,string>)[value]??value;}
}
