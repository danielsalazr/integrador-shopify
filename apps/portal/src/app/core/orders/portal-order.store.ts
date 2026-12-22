import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { DeliveryOrder, isOfferActive, remainingTime, statusLabel } from './order.model';
import { AuthSessionStore } from '../auth/auth-session.store';

interface OrderSnapshot {
  serverNow: number;
  orders: DeliveryOrder[];
}

@Injectable({ providedIn: 'root' })
export class PortalOrderStore {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthSessionStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sellerRecords = signal<DeliveryOrder[]>([]);
  private readonly globalRecords = signal<DeliveryOrder[]>([]);
  private readonly scope = signal<'seller' | 'operations'>('seller');
  private clockOffset = 0;
  private refreshSequence = 0;
  private started = false;
  readonly now = signal(Date.now());
  readonly error = signal('');
  readonly loading = signal(false);
  readonly acceptingId = signal<string | null>(null);
  readonly orders = computed(() =>
    this.scope() === 'seller' ? this.sellerRecords() : this.globalRecords(),
  );
  readonly offers = computed(() =>
    this.sellerRecords()
      .filter((order) => isOfferActive(order, this.auth.user()?.sellerId ?? '', this.now()))
      .sort((a, b) => (a.offerExpiresAt ?? 0) - (b.offerExpiresAt ?? 0)),
  );
  readonly assigned = computed(() =>
    this.sellerRecords().filter((order) => order.status === 'accepted'),
  );
  readonly history = computed(() =>
    this.sellerRecords().filter((order) => order.status === 'dispatched'),
  );

  constructor() {
    let lastIdentity = this.auth.user()?.id;
    effect(() => {
      const identity = this.auth.user()?.id;
      if (identity === lastIdentity) return;
      lastIdentity = identity;
      this.sellerRecords.set([]);
      this.globalRecords.set([]);
      this.error.set('');
      if (!identity) {
        this.started = false;
        this.refreshSequence++;
        this.loading.set(false);
      }
    });
    const clock = setInterval(() => this.now.set(Date.now() + this.clockOffset), 1000);
    // Consulta de respaldo en esta fase; SSE/Web Push siguen pendientes.
    const poll = setInterval(() => {
      if (this.started && !this.loading()) void this.refresh();
    }, 10000);
    this.destroyRef.onDestroy(() => {
      clearInterval(clock);
      clearInterval(poll);
    });
  }

  setScope(scope: 'seller' | 'operations'): void {
    this.scope.set(scope);
    this.started = true;
    void this.refresh();
  }

  async refresh(): Promise<boolean> {
    const identity = this.auth.user()?.id;
    if (!identity) return false;
    const sequence = ++this.refreshSequence;
    const scope = this.scope();
    this.loading.set(true);
    const sentAt = Date.now();
    try {
      const snapshot = await firstValueFrom(this.http.get<OrderSnapshot>(`/api/${scope}/orders`));
      if (sequence !== this.refreshSequence || identity !== this.auth.user()?.id) return false;
      this.clockOffset = snapshot.serverNow - (sentAt + Date.now()) / 2;
      this.now.set(Date.now() + this.clockOffset);
      (scope === 'seller' ? this.sellerRecords : this.globalRecords).set(snapshot.orders);
      this.error.set('');
      return true;
    } catch {
      if (sequence === this.refreshSequence)
        this.error.set(
          'No pudimos actualizar los pedidos. Comprueba que la API local esté iniciada y vuelve a consultar.',
        );
      return false;
    } finally {
      if (sequence === this.refreshSequence) this.loading.set(false);
    }
  }

  countdown(order: DeliveryOrder): string {
    return remainingTime(Math.min(order.offerExpiresAt ?? 0, order.searchExpiresAt), this.now());
  }
  label(order: DeliveryOrder): string {
    return statusLabel(order, this.now());
  }

  async accept(orderId: string): Promise<boolean> {
    const identity = this.auth.user()?.id;
    if (!identity) return false;
    if (this.acceptingId()) return false;
    const order = this.sellerRecords().find((item) => item.id === orderId);
    if (!order?.offerId) return false;
    this.acceptingId.set(orderId);
    try {
      await firstValueFrom(this.http.post(`/api/seller/offers/${order.offerId}/accept`, {}));
      if (identity !== this.auth.user()?.id) return false;
      // Se refleja la respuesta confirmada aun si la lectura posterior falla.
      this.sellerRecords.update((orders) =>
        orders.map((item) =>
          item.id === orderId ? { ...item, status: 'accepted', offerExpiresAt: null } : item,
        ),
      );
      await this.refresh();
      return true;
    } catch (error) {
      if (identity !== this.auth.user()?.id) return false;
      await this.refresh();
      this.error.set(
        error instanceof HttpErrorResponse && error.status === 409
          ? 'La oferta ya no está vigente. Se actualizó la lista de oportunidades.'
          : 'No pudimos confirmar el resultado. Consulta Mis pedidos antes de volver a intentar.',
      );
      return false;
    } finally {
      this.acceptingId.set(null);
    }
  }
}
