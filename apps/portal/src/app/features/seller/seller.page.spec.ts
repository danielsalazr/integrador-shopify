import { registerLocaleData } from '@angular/common';
import localeCo from '@angular/common/locales/es-CO';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { routes } from '../../app.routes';
import { DemoOrderStore } from '../../core/orders/demo-order.store';
import { PortalOrderStore } from '../../core/orders/portal-order.store';
import { signal } from '@angular/core';
import { AuthSessionStore, SessionUser } from '../../core/auth/auth-session.store';

registerLocaleData(localeCo);

describe('Flujo del portal seller con proveedor local', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('solicita confirmar disponibilidad y refleja la aceptacion al navegar', async () => {
    const user = signal<SessionUser | null>({
      id: 'user-test',
      displayName: 'Usuario prueba',
      role: 'seller',
      sellerId: 'seller-demo',
      sellerName: 'Seller ficticio',
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        {
          provide: AuthSessionStore,
          useValue: {
            user,
            restore: async () => user(),
            home: () =>
              user()?.role === 'operations' ? '/operations/orders' : '/seller/opportunities',
          },
        },
        {
          provide: PortalOrderStore,
          deps: [DemoOrderStore],
          useFactory: (demo: DemoOrderStore) => ({
            orders: demo.orders,
            offers: demo.offers,
            assigned: demo.assigned,
            history: demo.history,
            loading: signal(false),
            error: signal(''),
            acceptingId: signal(null),
            countdown: demo.countdown.bind(demo),
            label: demo.label.bind(demo),
            setScope: () => {},
            refresh: async () => true,
            accept: async (id: string) => demo.accept(id),
          }),
        },
      ],
    });
    const harness = await RouterTestingHarness.create('/seller/opportunities');
    const root = () => harness.routeNativeElement!;
    expect(root().querySelector('.alert-orb strong')?.textContent).toBe('2');
    (root().querySelector('.order-card button') as HTMLButtonElement).click();
    harness.detectChanges();
    expect(TestBed.inject(DemoOrderStore).offers()).toHaveLength(2);
    (root().querySelector('.confirm-box .primary-button') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(root().querySelector('.alert-orb strong')?.textContent).toBe('1');
    await harness.navigateByUrl('/seller/orders');
    expect(root().querySelectorAll('.order-card')).toHaveLength(2);
    user.set({ ...user()!, role: 'operations', sellerId: null, sellerName: null });
    await harness.navigateByUrl('/operations/orders');
    expect(root().querySelectorAll('tbody tr')).toHaveLength(6);
    expect(root().textContent).toContain('Atención propia');
  });
});
