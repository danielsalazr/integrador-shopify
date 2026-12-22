import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { SimulationApi, SimulationOverview, SimulationResult } from '../../core/simulation/simulation.api';
import { SellerApi, SellerRecord } from '../../core/sellers/seller.api';
@Component({ selector: 'app-simulation-page', imports: [ReactiveFormsModule, DatePipe], templateUrl: './simulation.page.html', styleUrl: './simulation.page.scss', changeDetection: ChangeDetectionStrategy.OnPush })
export class SimulationPage {
  private readonly api = inject(SimulationApi);
  private readonly sellerApi = inject(SellerApi);
  private readonly fb = inject(FormBuilder);
  readonly overview = signal<SimulationOverview>({ mappings: [], orders: [], histories: [], evaluations: [] });
  readonly sellers = signal<SellerRecord[]>([]);
  readonly selectedSeller = signal('');
  readonly histories = computed(() => this.overview().histories.filter(history => history.sellerId === this.selectedSeller()));
  readonly result = signal<SimulationResult | null>(null);
  readonly busy = signal(false); readonly error = signal(''); readonly message = signal(''); readonly fileName = signal('');
  private file: File | null = null;
  readonly mapping = this.fb.nonNullable.group({ sku: ['', [Validators.required, Validators.maxLength(100)]], itemId: [1, [Validators.min(1), Validators.max(2147483647), Validators.pattern(/^\d+$/)]], extension1Code: ['', [Validators.maxLength(60), Validators.pattern(/^\S*$/)]], extension2Code: ['', [Validators.maxLength(60), Validators.pattern(/^\S*$/)]], unitCode: ['', [Validators.maxLength(20), Validators.pattern(/^\S*$/)]] });
  readonly evaluation = this.fb.nonNullable.group({ orderId: ['', Validators.required], sellerId: ['', Validators.required], historyId: [''] });
  constructor() {
    this.evaluation.controls.sellerId.valueChanges.subscribe(id => { this.selectedSeller.set(id); this.evaluation.controls.historyId.setValue(''); this.result.set(null); });
    void this.refresh();
  }
  private async run(work: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    try { await work(); } catch (error) {
      const message = error instanceof HttpErrorResponse ? error.error?.message : null;
      this.error.set(typeof message === 'string' ? message : 'No fue posible completar la simulación. Consulta el estado antes de reintentar.');
    } finally { this.busy.set(false); }
  }
  async refresh() { await this.run(async () => { const [overview, sellers] = await Promise.all([this.api.overview(), this.sellerApi.list()]); this.overview.set(overview); this.sellers.set(sellers); }); }
  async saveMapping() {
    if (this.mapping.invalid) { this.mapping.markAllAsTouched(); return; }
    await this.run(async () => { const value = this.mapping.getRawValue(); await this.api.map({ ...value, unitCode: value.unitCode || undefined }); this.overview.set(await this.api.overview()); this.message.set('Equivalencia guardada para simulación.'); });
  }
  selectFile(event: Event) {
    const input = event.target as HTMLInputElement; this.file = input.files?.[0] ?? null;
    if (this.file && this.file.size > 20 * 1024 * 1024) { this.file = null; input.value = ''; this.error.set('El JSON admite máximo 20 MB.'); }
    this.fileName.set(this.file?.name ?? '');
  }
  async importHistory() {
    const id = this.evaluation.controls.sellerId.value;
    if (!id || !this.file) return;
    await this.run(async () => { await this.api.importHistory(id, this.file!); this.file = null; this.fileName.set(''); this.overview.set(await this.api.overview()); this.message.set('Histórico validado y guardado como muestra de simulación.'); });
  }
  async evaluate() {
    if (this.evaluation.invalid) { this.evaluation.markAllAsTouched(); return; }
    this.result.set(null);
    await this.run(async () => { const value = this.evaluation.getRawValue(); this.result.set(await this.api.evaluate({ ...value, historyId: value.historyId || undefined })); this.overview.set(await this.api.overview()); });
  }
  async open(id: string) { await this.run(async () => { this.result.set(await this.api.detail(id)); }); }
  outcome(value: string) { return value === 'candidate' ? 'Candidato simulado' : value === 'missing_references' ? 'Referencias faltantes en la muestra' : 'Validación incompleta'; }
  lineStatus(value: string) { return ({ matched: 'Coincide', missing: 'No aparece en la muestra', unmapped: 'Sin equivalencia', no_history: 'Sin histórico' } as Record<string, string>)[value] ?? value; }
}
