import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PortalOrderStore } from './portal-order.store';
import { createDemoOrders } from './demo-orders';
import { signal } from '@angular/core';
import { AuthSessionStore, SessionUser } from '../auth/auth-session.store';

describe('Portal conectado al contrato HTTP propio', () => {
  let store: PortalOrderStore;
  let http: HttpTestingController;
  let user: ReturnType<typeof signal<SessionUser | null>>;
  const snapshot = () => ({
    serverNow: Date.now(),
    orders: createDemoOrders(Date.now())
      .slice(0, 2)
      .map((order) => ({ ...order, offerId: `offer-${order.id}` })),
  });
  beforeEach(() => {
    user = signal<SessionUser | null>({
      id: 'user-test',
      displayName: 'Usuario de prueba',
      role: 'seller',
      sellerId: 'seller-demo',
      sellerName: 'Seller prueba',
    });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthSessionStore, useValue: { user } },
      ],
    });
    store = TestBed.inject(PortalOrderStore);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it('consulta las oportunidades en servidor y acepta usando el identificador de oferta', async () => {
    const data = snapshot();
    store.setScope('seller');
    const get = http.expectOne('/api/seller/orders');
    expect(get.request.headers.has('x-demo-actor')).toBe(false);
    get.flush(data);
    await Promise.resolve();
    expect(store.offers()).toHaveLength(2);
    const result = store.accept('demo-101');
    http.expectOne('/api/seller/offers/offer-demo-101/accept').flush({ accepted: true });
    await Promise.resolve();
    http.expectOne('/api/seller/orders').flush({
      serverNow: Date.now(),
      orders: data.orders.map((order) =>
        order.id === 'demo-101' ? { ...order, status: 'accepted', offerExpiresAt: null } : order,
      ),
    });
    expect(await result).toBe(true);
    expect(store.offers()).toHaveLength(1);
    expect(store.assigned()).toHaveLength(1);
  });

  it('no muestra datos ficticios si falla la API', async () => {
    store.setScope('seller');
    http.expectOne('/api/seller/orders').flush({}, { status: 503, statusText: 'Unavailable' });
    await Promise.resolve();
    expect(store.offers()).toHaveLength(0);
    expect(store.error()).toContain('No pudimos actualizar');
  });
  it('elimina los datos al terminar la sesión', async () => {
    store.setScope('seller');
    http.expectOne('/api/seller/orders').flush(snapshot());
    await Promise.resolve();
    expect(store.offers()).toHaveLength(2);
    user.set(null);
    TestBed.tick();
    expect(store.orders()).toHaveLength(0);
    expect(store.offers()).toHaveLength(0);
  });

  it('ignora una respuesta antigua al cambiar de vista', async () => {
    store.setScope('seller');
    const old = http.expectOne('/api/seller/orders');
    store.setScope('operations');
    http.expectOne('/api/operations/orders').flush({ serverNow: Date.now(), orders: [] });
    await Promise.resolve();
    old.flush(snapshot());
    await Promise.resolve();
    expect(store.orders()).toHaveLength(0);
    expect(store.offers()).toHaveLength(0);
  });

  it('consulta el resultado tras una respuesta de aceptación perdida, sin reintentar a ciegas', async () => {
    const data = snapshot();
    store.setScope('seller');
    http.expectOne('/api/seller/orders').flush(data);
    await Promise.resolve();
    const result = store.accept('demo-101');
    http.expectOne('/api/seller/offers/offer-demo-101/accept').error(new ProgressEvent('error'));
    await Promise.resolve();
    http.expectOne('/api/seller/orders').flush({
      serverNow: Date.now(),
      orders: data.orders.map((order) =>
        order.id === 'demo-101' ? { ...order, status: 'accepted', offerExpiresAt: null } : order,
      ),
    });
    expect(await result).toBe(false);
    expect(store.assigned()).toHaveLength(1);
    expect(store.error()).toContain('Consulta Mis pedidos');
  });
});
