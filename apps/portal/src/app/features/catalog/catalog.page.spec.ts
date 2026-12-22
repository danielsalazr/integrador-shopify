import { registerLocaleData } from '@angular/common';
import localeCo from '@angular/common/locales/es-CO';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalogApi } from '../../core/catalog/catalog.api';
import { CatalogPage } from './catalog.page';
registerLocaleData(localeCo);
describe('Carga unitaria y masiva de catálogo', () => {
  afterEach(() => TestBed.resetTestingModule());
  async function setup() {
    const plan = { title: 'Producto ficticio', handle: 'eka-siesa-1-1', unitCode: 'UND', capturedAt: new Date().toISOString(), priceList: '001', variants: [{ sku: 'SKU-FICTICIO', price: '12000.00', extension1Code: '01', extension2Code: '', barcode: '' }] };
    const batch = { id: 'batch-a', domain: 'catalog-test.myshopify.com', priceList: '001', createdAt: new Date().toISOString(), entries: [{ id: 'entry-a', itemId: 1, state: 'preview', message: '', productId: null, plan }] };
    const overview = { configured: true, domain: batch.domain, apiVersion: '2026-07', batches: [] };
    const api = { overview: vi.fn(async () => overview), preview: vi.fn(async () => batch), execute: vi.fn(async () => ({ ...batch, entries: [{ ...batch.entries[0], state: 'queued' }] })), detail: vi.fn(async () => batch), connection: vi.fn(), reconcile: vi.fn(async () => batch) };
    TestBed.configureTestingModule({ imports: [CatalogPage], providers: [{ provide: CatalogApi, useValue: api }] });
    const fixture = TestBed.createComponent(CatalogPage); await fixture.whenStable(); fixture.detectChanges();
    return { fixture, page: fixture.componentInstance, api, batch };
  }
  it('consulta un solo ítem y conserva vista previa sin ejecutar escrituras', async () => {
    const { page, api, fixture } = await setup(); page.form.controls.itemIds.setValue('1'); await page.preview(); fixture.detectChanges();
    expect(api.preview).toHaveBeenCalledWith(expect.objectContaining({ itemIds: [1], priceList: '001' }));
    expect(api.execute).not.toHaveBeenCalled(); expect(page.selection()).toEqual(['entry-a']);
    expect(fixture.nativeElement.textContent).toContain('productos en borrador');
  });
  it('admite lista masiva y bloquea varios ítems en modalidad unitaria', async () => {
    const { page, api } = await setup(); page.form.controls.itemIds.setValue('1, 2\n3'); await page.preview();
    expect(api.preview).not.toHaveBeenCalled();
    page.form.controls.mode.setValue('bulk'); await page.preview();
    expect(api.preview).toHaveBeenCalledWith(expect.objectContaining({ itemIds: [1, 2, 3] }));
  });
  it('envía selección y dominio confirmados; muestra estado de cola y permite recargar el lote', async () => {
    const { page, api, batch } = await setup(); page.batch.set(batch); page.selection.set(['entry-a']);
    await page.execute(); expect(api.execute).toHaveBeenCalledWith('batch-a', ['entry-a'], 'catalog-test.myshopify.com');
    expect(page.batch()?.entries[0].state).toBe('queued'); expect(page.selection()).toEqual([]);
    await page.open('batch-a'); expect(api.detail).toHaveBeenCalledWith('batch-a');
  });
  it('prepara actualización de SKU y colores usando solo la lista 001',async()=>{
    const {page,api}=await setup();page.form.patchValue({operation:'identity_upgrade',itemIds:'1'});await page.preview();
    expect(api.preview).toHaveBeenCalledWith(expect.objectContaining({operation:'identity_upgrade',priceList:'001'}));
    page.form.controls.priceList.setValue('002');expect(page.form.invalid).toBe(true);
  });
});
