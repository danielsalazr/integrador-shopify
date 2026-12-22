import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { CatalogApi, CatalogBatch, CatalogEntry, CatalogOverview, ShopConnection } from '../../core/catalog/catalog.api';
@Component({ selector: 'app-catalog-page', imports: [ReactiveFormsModule, DatePipe], templateUrl: './catalog.page.html', styleUrl: './catalog.page.scss', changeDetection: ChangeDetectionStrategy.OnPush })
export class CatalogPage {
  private readonly api = inject(CatalogApi);
  private readonly fb = inject(FormBuilder);
  private readonly destroy = inject(DestroyRef);
  private registrationId = crypto.randomUUID();
  private requestSignature = '';
  private disposed = false;
  readonly overview = signal<CatalogOverview>({ configured: false, domain: null, apiVersion: '', batches: [] });
  readonly connection = signal<ShopConnection | null>(null);
  readonly batch = signal<CatalogBatch | null>(null);
  readonly selection = signal<string[]>([]);
  readonly busy = signal(false); readonly error = signal(''); readonly message = signal(''); readonly confirming = signal(false);
  readonly active = computed(() => this.batch()?.entries.some(entry => ['queued', 'running'].includes(entry.state)) ?? false);
  readonly form = this.fb.nonNullable.group({ mode: ['single'], operation: ['create'], itemIds: ['', Validators.required], priceList: ['001', [Validators.required, Validators.pattern(/^001$/)]] });
  constructor() {
    void this.refresh();
    const timer = setInterval(() => { if (this.active() && !this.busy()) void this.poll(); }, 2000);
    this.destroy.onDestroy(() => { this.disposed = true; clearInterval(timer); });
  }
  private async run(work: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    try { await work(); } catch (error) {
      const message = error instanceof HttpErrorResponse ? error.error?.message : null;
      this.error.set(typeof message === 'string' ? message : 'No se pudo confirmar el resultado. Consulta el lote antes de reintentar.');
    } finally { this.busy.set(false); }
  }
  async refresh() { await this.run(async () => { this.overview.set(await this.api.overview()); }); }
  async inspect() { await this.run(async () => { this.connection.set(await this.api.connection()); }); }
  async preview() {
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const parts = value.itemIds.trim().split(/[,;\s]+/);
    if (parts.some(part => !/^[1-9]\d*$/.test(part))) { this.error.set('Indica IDs de ítem numéricos separados por coma o salto de línea.'); return; }
    const itemIds = [...new Set(parts.map(Number))];
    if (itemIds.some(id => !Number.isSafeInteger(id) || id > 2147483647) || itemIds.length > (value.mode === 'single' ? 1 : 20)) { this.error.set('Selecciona un ítem en carga unitaria o hasta 20 en carga masiva.'); return; }
    const signature = JSON.stringify({ itemIds, priceList: value.priceList, operation: value.operation });
    if (signature !== this.requestSignature) { this.registrationId = crypto.randomUUID(); this.requestSignature = signature; }
    this.confirming.set(false);
    await this.run(async () => {
      const batch = await this.api.preview({ registrationId: this.registrationId, itemIds, priceList: value.priceList, operation: value.operation });
      this.batch.set(batch); this.selection.set(batch.entries.filter(entry => entry.state === 'preview').map(entry => entry.id));
      this.registrationId = crypto.randomUUID();
      this.overview.set(await this.api.overview());
    });
  }
  toggle(id: string, checked: boolean) { this.selection.update(ids => checked ? [...new Set([...ids, id])] : ids.filter(value => value !== id)); this.confirming.set(false); }
  async open(id: string) { await this.run(async () => { this.batch.set(await this.api.detail(id)); this.selection.set([]); this.confirming.set(false); }); }
  async poll() {
    const current = this.batch(); if (!current) return;
    try { const updated = await this.api.detail(current.id); if (!this.disposed && this.batch()?.id === updated.id) this.batch.set(updated); } catch { /* La consulta manual informa errores sin repetir escrituras. */ }
  }
  async execute() {
    const batch = this.batch(); if (!batch?.domain || !this.selection().length) return;
    await this.run(async () => { this.batch.set(await this.api.execute(batch.id, this.selection(), batch.domain!)); this.selection.set([]); this.confirming.set(false); this.message.set('Carga registrada. Los resultados se actualizan por ítem.'); });
  }
  async reconcile(id: string) { await this.run(async () => { this.batch.set(await this.api.reconcile(id)); }); }
  status(value: string) { return ({ preview: 'Listo para cargar', invalid: 'Datos por revisar', queued: 'En cola', running: 'Procesando', succeeded: 'Borrador verificado', conflict: 'Conflicto', failed: 'Carga rechazada', uncertain: 'Pendiente de conciliación' } as Record<string, string>)[value] ?? value; }
  adminLink(entry: CatalogEntry) {
    const domain = this.batch()?.domain, id = entry.productId?.match(/^gid:\/\/shopify\/Product\/(\d+)$/)?.[1];
    return domain && /^[a-z0-9-]+\.myshopify\.com$/.test(domain) && id ? `https://${domain}/admin/products/${id}` : null;
  }
}
