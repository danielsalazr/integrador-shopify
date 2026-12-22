import { registerLocaleData } from '@angular/common';
import localeCo from '@angular/common/locales/es-CO';
import { TestBed } from '@angular/core/testing';
import { afterEach,describe,expect,it,vi } from 'vitest';
import { InventoryPage } from './inventory.page';
import { InventoryApi } from '../../core/inventory/inventory.api';
registerLocaleData(localeCo);
describe('Inventario por grupo de bodegas',()=>{
  afterEach(()=>TestBed.resetTestingModule());
  async function setup(){
    const settings={revision:1,warehouse_group:'TOC',location_id:null,quantity_rule:'pending',und_confirmed:false,missing_as_zero:false,enabled:false,interval_minutes:15,next_run_at:new Date().toISOString()};
    const run={id:'run-1',state:'preview',settings,source_rows:1,warehouses:['001'],captured_at:new Date().toISOString(),entries:[{id:'entry-1',mapping:{sku:'000123',itemId:1,extension2Code:'00002',unitCode:'UND'},source:[],state:'blocked',desired:null,expected:null,message:'Pendiente confirmar disponibilidad.'}]};
    const overview={settings,domain:'inventory-test.myshopify.com',runs:[]};
    const api={overview:vi.fn(async()=>overview),configure:vi.fn(async()=>overview),preview:vi.fn(async()=>run),locations:vi.fn(async()=>[]),execute:vi.fn(async()=>run),detail:vi.fn(async()=>run),reconcile:vi.fn(async()=>run)};
    TestBed.configureTestingModule({imports:[InventoryPage],providers:[{provide:InventoryApi,useValue:api}]});const fixture=TestBed.createComponent(InventoryPage);await fixture.whenStable();fixture.detectChanges();return {page:fixture.componentInstance,api,fixture};
  }
  it('distingue grupo de bodega de lista y presenta las referencias bloqueadas sin publicar',async()=>{
    const {page,api,fixture}=await setup();await page.preview();fixture.detectChanges();expect(api.execute).not.toHaveBeenCalled();expect(page.blocked()).toBe(1);expect(fixture.nativeElement.textContent).toContain('La lista de precios 001 no interviene');expect(fixture.nativeElement.textContent).toContain('00002');
  });
  it('guarda grupo editable y automatización con revisión de configuración',async()=>{
    const {page,api}=await setup();page.form.patchValue({warehouseGroup:'OTHER',intervalMinutes:30});await page.save();expect(api.configure).toHaveBeenCalledWith(expect.objectContaining({warehouseGroup:'OTHER',intervalMinutes:30,revision:1}));
    page.form.controls.intervalMinutes.setValue(1);await page.save();expect(api.configure).toHaveBeenCalledTimes(1);
  });
  it('separa UND de rollos y exige revisar ausencias al cambiar de grupo',async()=>{
    const {page,fixture}=await setup();page.form.controls.missingAsZero.setValue(true);page.form.controls.warehouseGroup.setValue('OTHER');
    expect(page.form.controls.missingAsZero.value).toBe(false);expect(fixture.nativeElement.textContent).toContain('MT se vende por rollo');
  });
});
