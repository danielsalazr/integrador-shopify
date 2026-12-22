import { ChangeDetectionStrategy,Component,DestroyRef,computed,inject,signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder,ReactiveFormsModule,Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { InventoryApi,InventoryLocation,InventoryOverview,InventoryRun } from '../../core/inventory/inventory.api';
@Component({selector:'app-inventory-page',imports:[ReactiveFormsModule,DatePipe],templateUrl:'./inventory.page.html',styleUrl:'../catalog/catalog.page.scss',changeDetection:ChangeDetectionStrategy.OnPush})
export class InventoryPage {
  private readonly api=inject(InventoryApi);private readonly fb=inject(FormBuilder);private readonly destroy=inject(DestroyRef);
  readonly overview=signal<InventoryOverview|null>(null);readonly locations=signal<InventoryLocation[]>([]);readonly run=signal<InventoryRun|null>(null);
  readonly busy=signal(false);readonly error=signal('');readonly message=signal('');readonly confirming=signal(false);
  readonly ready=computed(()=>this.run()?.entries.filter(entry=>entry.state==='ready').length??0);
  readonly blocked=computed(()=>this.run()?.entries.filter(entry=>entry.state==='blocked').length??0);
  readonly form=this.fb.nonNullable.group({warehouseGroup:['TOC',[Validators.required,Validators.pattern(/^[A-Za-z0-9_-]{1,20}$/)]],locationId:[''],quantityRule:['pending'],undConfirmed:[false],missingAsZero:[false],enabled:[false],intervalMinutes:[15,[Validators.required,Validators.min(5),Validators.max(1440)]]});
  constructor(){
    void this.refresh();
    const groupChanges=this.form.controls.warehouseGroup.valueChanges.subscribe(group=>{if(group!==this.overview()?.settings.warehouse_group)this.form.controls.missingAsZero.setValue(false);});
    const timer=setInterval(()=>{const run=this.run();if(run && ['queued','running'].includes(run.state) && !this.busy())void this.open(run.id);},2500);
    this.destroy.onDestroy(()=>{clearInterval(timer);groupChanges.unsubscribe();});
  }
  private async perform(work:()=>Promise<void>){
    if(this.busy())return;this.busy.set(true);this.error.set('');this.message.set('');
    try{await work();}catch(error){const message=error instanceof HttpErrorResponse?error.error?.message:null;this.error.set(typeof message==='string'?message:'No se pudo completar la operación. Consulta el estado antes de repetir.');}finally{this.busy.set(false);}
  }
  private apply(value:InventoryOverview){const s=value.settings;this.overview.set(value);this.form.reset({warehouseGroup:s.warehouse_group,locationId:s.location_id??'',quantityRule:s.quantity_rule,undConfirmed:s.und_confirmed,missingAsZero:s.missing_as_zero,enabled:s.enabled,intervalMinutes:s.interval_minutes});}
  async refresh(){await this.perform(async()=>{this.apply(await this.api.overview());});}
  async loadLocations(){await this.perform(async()=>{this.locations.set(await this.api.locations());});}
  async save(){if(this.form.invalid)return;await this.perform(async()=>{const value=this.form.getRawValue();this.apply(await this.api.configure({...value,locationId:value.locationId||undefined,revision:this.overview()!.settings.revision}));this.run.set(null);this.confirming.set(false);this.message.set('Configuración guardada. Prepara una captura nueva para validar el resultado.');});}
  async preview(){this.confirming.set(false);await this.perform(async()=>{this.run.set(await this.api.preview(crypto.randomUUID()));});}
  async open(id:string){this.confirming.set(false);await this.perform(async()=>{this.run.set(await this.api.detail(id));});}
  async execute(){const run=this.run(),domain=this.overview()?.domain;if(!run || !domain)return;await this.perform(async()=>{this.run.set(await this.api.execute(run.id,domain));this.confirming.set(false);});}
  async reconcile(){const run=this.run();if(run)await this.perform(async()=>{this.run.set(await this.api.reconcile(run.id));});}
  status(state:string){return ({preview:'Vista previa',queued:'En cola',running:'Sincronizando',succeeded:'Verificado',partial:'Revisar referencias pendientes',failed:'No completado',uncertain:'Requiere conciliación',expired:'Captura vencida',blocked:'Bloqueado',ready:'Listo',writing:'Enviando',unchanged:'Sin cambios',conflict:'Revisar conflicto'} as Record<string,string>)[state]??state;}
}
