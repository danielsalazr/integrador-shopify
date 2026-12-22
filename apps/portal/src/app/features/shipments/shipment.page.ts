import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthSessionStore } from '../../core/auth/auth-session.store';
import { ShipmentApi, ShipmentDetail } from '../../core/shipments/shipment.api';
@Component({
  selector: 'app-shipment-page',
  imports: [ReactiveFormsModule, RouterLink, DatePipe],
  templateUrl: './shipment.page.html',
  styleUrl: './shipment.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShipmentPage {
  private readonly api = inject(ShipmentApi);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(AuthSessionStore);
  readonly detail = signal<ShipmentDetail | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly confirming = signal(false);
  readonly fileName = signal('');
  private file: File | null = null;
  private orderId = '';
  private sequence = 0;
  readonly form = this.fb.nonNullable.group({
    carrier: ['', [Validators.maxLength(80)]],
    trackingNumber: ['', [Validators.maxLength(100)]],
    notes: ['', [Validators.maxLength(1000)]],
    quantities: this.fb.nonNullable.array<number>([]),
  });
  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.orderId = params.get('orderId') ?? '';
      this.message.set('');
      this.file = null;
      this.fileName.set('');
      void this.load();
    });
    this.destroyRef.onDestroy(() => {
      this.sequence++;
    });
  }
  async load(): Promise<void> {
    const sequence = ++this.sequence;
    this.busy.set(true);
    this.error.set('');
    try {
      const detail = await this.api.detail(this.orderId);
      if (sequence !== this.sequence) return;
      this.detail.set(detail);
      this.confirming.set(false);
      const quantities = this.form.controls.quantities;
      quantities.clear();
      for (const line of detail.lines)
        quantities.push(
          this.fb.nonNullable.control(line.dispatchedQuantity, [
            Validators.required,
            Validators.min(0),
            Validators.max(line.quantity),
            Validators.pattern(/^\d+$/),
          ]),
        );
      this.form.patchValue({
        carrier: detail.shipment.carrier,
        trackingNumber: detail.shipment.trackingNumber,
        notes: detail.shipment.notes,
      });
      if (detail.canEdit) {
        this.form.enable();
        if (detail.shipment.status === 'confirmed') quantities.disable();
      }
      else this.form.disable();
      this.form.markAsPristine();
    } catch (error) {
      if (sequence === this.sequence) {
        this.detail.set(null);
        this.error.set(this.explain(error, 'No pudimos consultar el despacho.'));
      }
    } finally {
      if (sequence === this.sequence) this.busy.set(false);
    }
  }
  private explain(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse && [400, 403, 404, 409, 413].includes(error.status)) {
      const message = error.error?.message;
      if (typeof message === 'string') return message;
      if (Array.isArray(message)) return message.join('. ');
    }
    return fallback;
  }
  async save(): Promise<void> {
    const detail = this.detail();
    if (!detail?.canEdit || this.busy()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Revisa las cantidades y los datos del despacho.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    const values = this.form.getRawValue();
    try {
      await this.api.save(detail.order.id, {
        version: detail.shipment.version,
        carrier: values.carrier,
        trackingNumber: values.trackingNumber,
        notes: values.notes,
        lines: detail.lines.map((line, index) => ({
          lineId: line.id,
          quantity: values.quantities[index],
        })),
      });
      await this.load();
      this.message.set(detail.shipment.status === 'confirmed'
        ? 'Información del despacho actualizada.'
        : 'Borrador guardado. El pedido sigue pendiente de despacho.');
    } catch (error) {
      this.error.set(
        this.explain(
          error,
          'No pudimos confirmar el guardado. Consulta el estado antes de volver a intentar.',
        ),
      );
    } finally {
      this.busy.set(false);
    }
  }
  selectFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.file = input.files?.[0] ?? null;
    if (
      this.file &&
      (this.file.size > 5 * 1024 * 1024 ||
        !['image/jpeg', 'image/png', 'image/webp'].includes(this.file.type))
    ) {
      this.error.set('Selecciona JPG, PNG o WebP de máximo 5 MB.');
      this.file = null;
      input.value = '';
    }
    this.fileName.set(this.file?.name ?? '');
  }
  async upload(): Promise<void> {
    const detail = this.detail();
    if (!detail?.canEdit || !this.file || this.busy()) return;
    if (this.form.dirty) {
      this.error.set('Guarda los cambios del borrador antes de subir la fotografía.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    try {
      await this.api.upload(detail.order.id, detail.shipment.version, this.file);
      this.file = null;
      this.fileName.set('');
      await this.load();
      this.message.set('Fotografía guardada de forma privada.');
    } catch (error) {
      this.error.set(
        this.explain(
          error,
          'No pudimos confirmar la carga. Consulta el estado antes de reintentar.',
        ),
      );
    } finally {
      this.busy.set(false);
    }
  }
  missingEvidence(): string[] {
    const shipment = this.detail()?.shipment;
    if (!shipment) return [];
    return [!shipment.carrier && 'transportista', !shipment.trackingNumber && 'número de guía', !shipment.hasPhoto && 'fotografía'].filter((item): item is string => !!item);
  }
  async confirm(): Promise<void> {
    const detail = this.detail();
    if (!detail?.canEdit || detail.shipment.status === 'confirmed' || this.busy()) return;
    if (this.form.dirty) {
      this.error.set('Guarda los cambios antes de confirmar el despacho.');
      this.confirming.set(false);
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    try {
      await this.api.confirm(detail.order.id, detail.shipment.version);
      await this.load();
      this.message.set('Despacho registrado. La entrega al comprador sigue sin confirmar.');
    } catch (error) {
      this.error.set(
        this.explain(
          error,
          'No pudimos confirmar el resultado. Consulta el pedido antes de reintentar.',
        ),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
