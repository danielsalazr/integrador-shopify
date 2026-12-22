import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { createDemoOrders, DEMO_SELLER_ID } from './demo-orders';
import { isOfferActive, remainingTime, statusLabel, DeliveryOrder } from './order.model';

// Adaptador local; no implementa asignación ni persistencia de producción.
@Injectable({ providedIn: 'root' })
export class DemoOrderStore {
  private readonly destroyRef = inject(DestroyRef);
  private readonly records = signal(createDemoOrders(Date.now()));
  readonly now = signal(Date.now());
  readonly orders = this.records.asReadonly();
  readonly offers = computed(() =>
    this.records()
      .filter((order) => isOfferActive(order, DEMO_SELLER_ID, this.now()))
      .sort((a, b) => (a.offerExpiresAt ?? 0) - (b.offerExpiresAt ?? 0)),
  );
  readonly assigned = computed(() =>
    this.records().filter(
      (order) => order.sellerId === DEMO_SELLER_ID && order.status === 'accepted',
    ),
  );
  readonly history = computed(() =>
    this.records().filter(
      (order) => order.sellerId === DEMO_SELLER_ID && order.status === 'dispatched',
    ),
  );

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  countdown(order: DeliveryOrder): string {
    return remainingTime(Math.min(order.offerExpiresAt ?? 0, order.searchExpiresAt), this.now());
  }
  label(order: DeliveryOrder): string {
    return statusLabel(order, this.now());
  }

  accept(orderId: string): boolean {
    const now = Date.now();
    this.now.set(now);
    const order = this.records().find((item) => item.id === orderId);
    if (!order || !isOfferActive(order, DEMO_SELLER_ID, now)) return false;
    this.records.update((orders) =>
      orders.map((item) =>
        item.id === orderId ? { ...item, status: 'accepted', offerExpiresAt: null } : item,
      ),
    );
    return true;
  }
}
