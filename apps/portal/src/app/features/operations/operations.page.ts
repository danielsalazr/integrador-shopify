import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PortalOrderStore } from '../../core/orders/portal-order.store';
@Component({
  selector: 'app-operations-page',
  imports: [CurrencyPipe, RouterLink],
  templateUrl: './operations.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OperationsPage {
  readonly store = inject(PortalOrderStore);
  constructor() {
    this.store.setScope('operations');
  }
  readonly waiting = computed(
    () =>
      this.store
        .orders()
        .filter((order) => order.status === 'offered' || order.status === 'searching').length,
  );
  readonly pending = computed(
    () => this.store.orders().filter((order) => order.status === 'accepted').length,
  );
  readonly inHouse = computed(
    () => this.store.orders().filter((order) => order.status === 'in_house').length,
  );
}
