import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SellerApi } from '../../core/sellers/seller.api';
import { SellersPage } from './sellers.page';
describe('Registro de sellers y consulta por identidad guardada', () => {
  afterEach(() => TestBed.resetTestingModule());
  async function setup() {
    const row = { id: 'seller-test', name: 'Mayorista ficticio', active: true, hasCustomerIdentity: true, maskedCustomerNit: '••••001' };
    const api = { list: vi.fn(async () => [row]), create: vi.fn(async () => ({})), link: vi.fn(async () => ({})), check: vi.fn(async () => ({ variants: [], coverage: 'partial', limitReached: false, scope: { months: 6, top: 20 } })) };
    TestBed.configureTestingModule({ imports: [SellersPage], providers: [{ provide: SellerApi, useValue: api }] });
    const fixture = TestBed.createComponent(SellersPage); await fixture.whenStable(); fixture.detectChanges();
    return { fixture, page: fixture.componentInstance, api, row };
  }
  it('exige NIT y nombre; crea el seller y limpia su identidad del formulario', async () => {
    const { page, api } = await setup(); await page.create(); expect(api.create).not.toHaveBeenCalled();
    page.creation.setValue({ name: 'Mayorista ficticio', customerNit: 'FICTICIO-001' });
    await page.create(); expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ customerNit: 'FICTICIO-001', name: 'Mayorista ficticio' }));
    expect(page.creation.controls.customerNit.value).toBe('');
    expect(page.message()).toContain('Seller creado');
  });
  it('consulta con sellerId e itemId sin enviar NIT desde la pantalla y advierte alcance parcial', async () => {
    const { page, row, api, fixture } = await setup(); page.select(row); page.query.setValue({ itemId: 123 });
    await page.check(); fixture.detectChanges(); expect(api.check).toHaveBeenCalledWith('seller-test', 123);
    expect(fixture.nativeElement.textContent).toContain('Una variante ausente no demuestra');
    expect(fixture.nativeElement.textContent).not.toContain('FICTICIO-001');
  });
  it('permite asociar identidad pendiente antes de consultar compras', async () => {
    const { page, row, api } = await setup(); page.select({ ...row, hasCustomerIdentity: false, maskedCustomerNit: null });
    await page.check(); expect(api.check).not.toHaveBeenCalled();
    page.identity.setValue({ customerNit: 'FICTICIO-001' }); await page.link();
    expect(api.link).toHaveBeenCalledWith('seller-test', 'FICTICIO-001');
    expect(page.identity.controls.customerNit.value).toBe('');
  });
});
