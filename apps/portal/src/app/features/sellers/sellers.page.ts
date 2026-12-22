import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { SellerApi, SellerHistoryResult, SellerRecord } from '../../core/sellers/seller.api';
@Component({
  selector: 'app-sellers-page',
  imports: [ReactiveFormsModule],
  templateUrl: './sellers.page.html',
  styleUrl: './sellers.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SellersPage {
  private readonly api = inject(SellerApi);
  private readonly fb = inject(FormBuilder);
  private registrationId = crypto.randomUUID();
  readonly sellers = signal<SellerRecord[]>([]);
  readonly selected = signal<SellerRecord | null>(null);
  readonly result = signal<SellerHistoryResult | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly creation = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    customerNit: ['', [Validators.required, Validators.pattern(/^[A-Za-z0-9][A-Za-z0-9.-]{2,29}$/)]],
  });
  readonly identity = this.fb.nonNullable.group({ customerNit: ['', [Validators.required, Validators.pattern(/^[A-Za-z0-9][A-Za-z0-9.-]{2,29}$/)]] });
  readonly query = this.fb.nonNullable.group({ itemId: [1, [Validators.required, Validators.min(1), Validators.max(2147483647), Validators.pattern(/^\d+$/)]] });
  constructor() { void this.refresh(); }
  private async run(work: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    try { await work(); }
    catch (error) {
      const message = error instanceof HttpErrorResponse ? error.error?.message : null;
      this.error.set(typeof message === 'string' ? message : 'No se pudo completar la solicitud. Consulta la lista antes de reintentar.');
    } finally { this.busy.set(false); }
  }
  async refresh() { await this.run(async () => { this.sellers.set(await this.api.list()); }); }
  select(seller: SellerRecord) {
    if (this.busy()) return;
    this.selected.set(seller); this.result.set(null); this.identity.reset(); this.message.set(''); this.error.set('');
  }
  async create() {
    if (this.creation.invalid) { this.creation.markAllAsTouched(); return; }
    await this.run(async () => {
      await this.api.create({ registrationId: this.registrationId, ...this.creation.getRawValue() });
      // Limpiar el NIT del formulario en cuanto se confirma persistencia.
      this.creation.reset(); this.registrationId = crypto.randomUUID();
      this.sellers.set(await this.api.list());
      this.message.set('Seller creado con su NIT asociado. El acceso de sus usuarios se configura por separado.');
    });
  }
  async link() {
    const seller = this.selected();
    if (!seller || this.identity.invalid) { this.identity.markAllAsTouched(); return; }
    await this.run(async () => {
      await this.api.link(seller.id, this.identity.getRawValue().customerNit);
      this.identity.reset();
      const rows = await this.api.list(); this.sellers.set(rows);
      this.selected.set(rows.find(row => row.id === seller.id) ?? null);
      this.message.set('NIT asociado al seller.');
    });
  }
  async check() {
    const seller = this.selected();
    if (!seller?.hasCustomerIdentity || this.query.invalid) return;
    this.result.set(null);
    await this.run(async () => { this.result.set(await this.api.check(seller.id, this.query.getRawValue().itemId)); });
  }
}
