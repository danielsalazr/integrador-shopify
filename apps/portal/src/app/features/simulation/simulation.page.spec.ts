import { registerLocaleData } from '@angular/common';
import localeCo from '@angular/common/locales/es-CO';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimulationPage } from './simulation.page';
import { SimulationApi } from '../../core/simulation/simulation.api';
import { SellerApi } from '../../core/sellers/seller.api';
registerLocaleData(localeCo);
describe('Simulación de candidatura en operación', () => {
  afterEach(() => TestBed.resetTestingModule());
  async function setup() {
    const overview = { mappings: [], histories: [], orders: [{ id: 'order-a', number: 'DEMO-SIM' }], evaluations: [] };
    const result = { id: 'evaluation-a', createdAt: new Date().toISOString(), outcome: 'missing_references', order: { id: 'order-a', number: 'DEMO-SIM' }, seller: { id: 'seller-a', name: 'Mayorista ficticio' }, history: null, scope: { months: 6 }, warnings: ['La unidad está pendiente de validar.'], lines: [{ sku: 'SKU-A', quantity: 1, mapping: null, status: 'unmapped' }], assignmentChanged: false };
    const api = { overview: vi.fn(async () => overview), map: vi.fn(async () => ({})), evaluate: vi.fn(async () => result), importHistory: vi.fn(async () => ({})), detail: vi.fn(async () => result) };
    TestBed.configureTestingModule({ imports: [SimulationPage], providers: [{ provide: SimulationApi, useValue: api }, { provide: SellerApi, useValue: { list: async () => [{ id: 'seller-a', name: 'Mayorista ficticio' }] } }] });
    const fixture = TestBed.createComponent(SimulationPage); await fixture.whenStable(); fixture.detectChanges();
    return { fixture, page: fixture.componentInstance, api };
  }
  it('guarda equivalencia exacta sin inventar unidad y no evalúa automáticamente', async () => {
    const { page, api } = await setup(); page.mapping.patchValue({ sku: 'SKU-A', itemId: 12, extension1Code: '01' });
    await page.saveMapping(); expect(api.map).toHaveBeenCalledWith({ sku: 'SKU-A', itemId: 12, extension1Code: '01', extension2Code: '', unitCode: undefined });
    expect(api.evaluate).not.toHaveBeenCalled();
  });
  it('muestra referencias faltantes y carácter provisional; evalúa solo pedido y seller', async () => {
    const { page, api, fixture } = await setup(); page.evaluation.patchValue({ orderId: 'order-a', sellerId: 'seller-a' });
    await page.evaluate(); fixture.detectChanges();
    expect(api.evaluate).toHaveBeenCalledWith({ orderId: 'order-a', sellerId: 'seller-a', historyId: undefined });
    expect(fixture.nativeElement.textContent).toContain('Referencias faltantes en la muestra');
    expect(fixture.nativeElement.textContent).toContain('Sin equivalencia');
    expect(fixture.nativeElement.textContent).toContain('no genera ofertas');
    expect(fixture.nativeElement.textContent).toContain('unidad está pendiente');
  });
  it('al cambiar seller limpia la muestra anterior y permite abrir evidencia guardada', async () => {
    const { page, api } = await setup(); page.evaluation.patchValue({ sellerId: 'seller-a', historyId: 'history-a' });
    page.evaluation.controls.sellerId.setValue('seller-b'); expect(page.evaluation.controls.historyId.value).toBe('');
    await page.open('evaluation-a'); expect(api.detail).toHaveBeenCalledWith('evaluation-a'); expect(page.result()?.id).toBe('evaluation-a');
  });
});
