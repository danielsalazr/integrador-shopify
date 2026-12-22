import { registerLocaleData } from '@angular/common';
import localeCo from '@angular/common/locales/es-CO';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app.routes';
import { AuthSessionStore } from '../../core/auth/auth-session.store';
import { ShipmentApi, ShipmentDetail } from '../../core/shipments/shipment.api';
import { ShipmentPage } from './shipment.page';
registerLocaleData(localeCo);
describe('Gestión del despacho en el portal', () => {
  afterEach(() => TestBed.resetTestingModule());
  const detail = (canEdit = true): ShipmentDetail => ({
    order: {
      id: 'order-test',
      number: 'DEMO-SHIP',
      city: 'Ciudad ficticia',
      status: canEdit ? 'assigned' : 'dispatched',
      sellerName: 'Seller ficticio',
    },
    shipment: {
      status: canEdit ? 'none' : 'confirmed',
      version: canEdit ? 0 : 3,
      carrier: '',
      trackingNumber: '',
      notes: '',
      hasPhoto: false,
      photoUrl: null,
      updatedAt: null,
      confirmedAt: canEdit ? null : 1794240000000,
    },
    lines: [
      {
        id: '10',
        sku: 'DEMO-001',
        name: 'Referencia ficticia',
        quantity: 2,
        dispatchedQuantity: 0,
      },
    ],
    canEdit,
    requirements: { carrier: true, trackingNumber: true, photo: true },
  });
  async function setup(data: ShipmentDetail, save = vi.fn(async () => ({ version: 1 }))) {
    const user = signal({
      id: 'user-test',
      displayName: 'Cuenta ficticia',
      role: data.canEdit ? 'seller' : 'operations',
      sellerId: data.canEdit ? 'seller-demo' : null,
      sellerName: 'Seller ficticio',
    });
    const read = vi.fn(async () => data);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        {
          provide: AuthSessionStore,
          useValue: { user, restore: async () => user(), home: () => '/seller/orders' },
        },
        {
          provide: ShipmentApi,
          useValue: { detail: read, save, upload: vi.fn(), confirm: vi.fn() },
        },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl(
      `/${data.canEdit ? 'seller' : 'operations'}/orders/order-test`,
      ShipmentPage,
    );
    await harness.fixture.whenStable();
    harness.detectChanges();
    return { harness, component, save, read };
  }
  it('guarda la relación con IDs y cantidades del pedido sin confirmar automáticamente', async () => {
    const { harness, component, save } = await setup(detail());
    component.form.controls.quantities.at(0).setValue(2);
    component.form.controls.carrier.setValue('Transportista ficticio');
    await component.save();
    harness.detectChanges();
    expect(save).toHaveBeenCalledWith(
      'order-test',
      expect.objectContaining({ version: 0, lines: [{ lineId: '10', quantity: 2 }] }),
    );
    expect(harness.routeNativeElement?.textContent).toContain('El pedido sigue pendiente');
  });
  it('impide guardar cantidades excesivas y conserva cambios ante conflicto de versión', async () => {
    const save = vi
      .fn()
      .mockRejectedValue(
        new HttpErrorResponse({
          status: 409,
          error: { message: 'El despacho cambió en otra sesión.' },
        }),
      );
    const { component, read } = await setup(detail(), save);
    component.form.controls.quantities.at(0).setValue(3);
    await component.save();
    expect(save).not.toHaveBeenCalled();
    component.form.controls.quantities.at(0).setValue(2);
    component.form.controls.notes.setValue('Cambio sin guardar');
    await component.save();
    expect(component.error()).toContain('otra sesión');
    expect(component.form.controls.notes.value).toBe('Cambio sin guardar');
    expect(read).toHaveBeenCalledTimes(1);
  });
  it('advierte pendientes y permite completarlos tras confirmar sin editar cantidades', async () => {
    const data = detail();
    data.shipment.status = 'confirmed';
    data.shipment.version = 2;
    data.shipment.confirmedAt = 1794240000000;
    data.order.status = 'dispatched';
    data.lines[0].dispatchedQuantity = 2;
    data.requirements = { carrier: false, trackingNumber: false, photo: false };
    const { harness, component, save } = await setup(data);
    expect(component.form.controls.quantities.disabled).toBe(true);
    expect(component.form.controls.trackingNumber.enabled).toBe(true);
    expect(harness.routeNativeElement?.textContent).toContain('puede generar consecuencias');
    expect(harness.routeNativeElement?.textContent).toContain('actualizando este registro');
    expect(harness.routeNativeElement?.textContent).toContain('Actualizar información');
    expect(harness.routeNativeElement?.textContent).not.toContain('Registrar despacho completo');
    component.form.controls.trackingNumber.setValue('GUIA-FICTICIA');
    await component.save();
    expect(save).toHaveBeenCalledWith('order-test', expect.objectContaining({ version: 2, lines: [{ lineId: '10', quantity: 2 }] }));
    expect(component.message()).toBe('Información del despacho actualizada.');
    data.shipment.carrier = 'Transportista ficticio';
    data.shipment.trackingNumber = 'GUIA-FICTICIA';
    data.shipment.hasPhoto = true;
    await component.load();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Información del despacho incompleta');
  });
  it('muestra la advertencia también al confirmar con información pendiente', async () => {
    const data = detail();
    data.shipment.version = 1;
    const { harness, component } = await setup(data);
    component.confirming.set(true);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Confirmaré con información pendiente');
    expect(harness.routeNativeElement?.textContent).toContain('Debo completar la información');
  });
  it('presenta el despacho confirmado a operación sin acciones de edición', async () => {
    const { harness, component } = await setup(detail(false));
    expect(component.form.disabled).toBe(true);
    const buttons = Array.from(harness.routeNativeElement!.querySelectorAll('button')).map(
      (button) => button.textContent,
    );
    expect(buttons.some((text) => text?.includes('Guardar borrador'))).toBe(false);
    expect(buttons.some((text) => text?.includes('Confirmar despacho'))).toBe(false);
    expect(harness.routeNativeElement?.textContent).toContain('No confirman su recepción');
  });
});
