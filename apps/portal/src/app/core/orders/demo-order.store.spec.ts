import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoOrderStore } from './demo-order.store';

describe('Aceptacion local de demostracion', () => {
  let store: DemoOrderStore;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-05T15:00:00Z'));
    TestBed.configureTestingModule({});
    store = TestBed.inject(DemoOrderStore);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('acepta un pedido sin cambiar las demas ofertas y bloquea duplicados', () => {
    const untouched = store.offers().find((order) => order.id === 'demo-102')!;
    expect(store.accept('demo-101')).toBe(true);
    expect(store.accept('demo-101')).toBe(false);
    expect(store.offers()).toEqual([untouched]);
    expect(store.assigned().map((order) => order.id)).toContain('demo-101');
  });

  it('oculta ofertas vencidas y valida la hora al aceptar sin esperar el siguiente tick', () => {
    vi.setSystemTime(new Date('2026-11-05T15:13:00Z'));
    expect(store.accept('demo-102')).toBe(false);
    expect(store.offers().map((order) => order.id)).toEqual(['demo-101']);
  });

  it('no permite aceptar pedidos de otro seller o desconocidos', () => {
    expect(store.accept('demo-105')).toBe(false);
    expect(store.accept('missing')).toBe(false);
  });

  it('actualiza el contador y elimina todas las ofertas al cumplirse sus plazos', () => {
    vi.advanceTimersByTime(20 * 60_000);
    expect(store.offers()).toHaveLength(0);
  });
});
