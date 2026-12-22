import { describe, expect, it } from 'vitest';
import { createDemoOrders, DEMO_SELLER_ID } from './demo-orders';
import { isOfferActive, remainingTime } from './order.model';

describe('Vigencia de ofertas', () => {
  const now = 1_800_000_000_000;
  const order = createDemoOrders(now)[0];

  it('rechaza ofertas en el instante exacto de vencimiento individual', () => {
    expect(isOfferActive(order, DEMO_SELLER_ID, now + 20 * 60_000 - 1)).toBe(true);
    expect(isOfferActive(order, DEMO_SELLER_ID, now + 20 * 60_000)).toBe(false);
  });

  it('respeta el limite global aunque quede plazo individual', () => {
    const shortened = { ...order, searchExpiresAt: now + 1000 };
    expect(isOfferActive(shortened, DEMO_SELLER_ID, now + 1000)).toBe(false);
  });

  it('no expone ofertas de otro seller ni pedidos ya aceptados', () => {
    expect(isOfferActive(order, 'other', now)).toBe(false);
    expect(isOfferActive({ ...order, status: 'accepted' }, DEMO_SELLER_ID, now)).toBe(false);
  });

  it('muestra segundos parciales y nunca tiempos negativos', () => {
    expect(remainingTime(now + 60_001, now)).toBe('01:01');
    expect(remainingTime(now - 1000, now)).toBe('00:00');
  });
});
