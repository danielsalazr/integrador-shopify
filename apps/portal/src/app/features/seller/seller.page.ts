import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PortalOrderStore } from '../../core/orders/portal-order.store';
import { AuthSessionStore } from '../../core/auth/auth-session.store';

@Component({
  selector: 'app-seller-page',
  imports: [CurrencyPipe, RouterLink],
  templateUrl: './seller.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SellerPage {
  readonly store = inject(PortalOrderStore);
  readonly auth = inject(AuthSessionStore);
  readonly view = inject(ActivatedRoute).snapshot.data['view'] as
    'opportunities' | 'orders' | 'history';
  readonly selectedId = signal<string | null>(null);
  readonly message = signal('');
  readonly items = computed(() =>
    this.view === 'orders'
      ? this.store.assigned()
      : this.view === 'history'
        ? this.store.history()
        : this.store.offers(),
  );
  readonly title =
    this.view === 'orders'
      ? 'Mis pedidos'
      : this.view === 'history'
        ? 'Histórico de despachos'
        : 'Tus próximas entregas';
  readonly description =
    this.view === 'opportunities'
      ? 'Nuevas oportunidades para tu negocio. Revisa las referencias y confirma tu disponibilidad.'
      : this.view === 'orders'
        ? 'Organiza el alistamiento de los pedidos que aceptaste.'
        : 'Consulta los pedidos despachados. El despacho no confirma la recepción del comprador.';

  constructor() {
    this.store.setScope('seller');
  }

  async accept(id: string): Promise<void> {
    this.message.set(
      (await this.store.accept(id))
        ? 'Pedido aceptado. Ya está en Mis pedidos y su asignación quedó guardada.'
        : 'No se confirmó la aceptación. Revisa el aviso y consulta el estado del pedido.',
    );
    this.selectedId.set(null);
  }
}
