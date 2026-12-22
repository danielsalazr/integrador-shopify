import { DeliveryOrder } from './order.model';
export const DEMO_SELLER_ID = 'seller-demo';

export function createDemoOrders(now: number): DeliveryOrder[] {
  const minute = 60_000;
  const base = {
    sellerId: DEMO_SELLER_ID,
    sellerName: 'Mayorista Demo',
    searchExpiresAt: now + 120 * minute,
  };
  return [
    {
      ...base,
      id: 'demo-101',
      number: 'DEMO-101',
      city: 'Bogotá',
      status: 'offered',
      offerExpiresAt: now + 20 * minute,
      totalCop: 286000,
      lines: [
        { sku: 'DEMO-001', name: 'Referencia de demostración A', quantity: 4 },
        { sku: 'DEMO-002', name: 'Referencia de demostración B', quantity: 2 },
      ],
    },
    {
      ...base,
      id: 'demo-102',
      number: 'DEMO-102',
      city: 'Medellín',
      status: 'offered',
      offerExpiresAt: now + 13 * minute,
      totalCop: 148000,
      lines: [{ sku: 'DEMO-003', name: 'Referencia de demostración C', quantity: 3 }],
    },
    {
      ...base,
      id: 'demo-103',
      number: 'DEMO-103',
      city: 'Cali',
      status: 'accepted',
      offerExpiresAt: null,
      totalCop: 192000,
      lines: [{ sku: 'DEMO-001', name: 'Referencia de demostración A', quantity: 2 }],
    },
    {
      ...base,
      id: 'demo-104',
      number: 'DEMO-104',
      city: 'Bogotá',
      status: 'dispatched',
      offerExpiresAt: null,
      totalCop: 96000,
      tracking: 'GUIA-FICTICIA-104',
      lines: [{ sku: 'DEMO-002', name: 'Referencia de demostración B', quantity: 1 }],
    },
    {
      ...base,
      id: 'demo-105',
      number: 'DEMO-105',
      city: 'Barranquilla',
      sellerId: 'seller-other',
      sellerName: 'Mayorista Ejemplo',
      status: 'offered',
      offerExpiresAt: now + 18 * minute,
      totalCop: 215000,
      lines: [{ sku: 'DEMO-004', name: 'Referencia de demostración D', quantity: 5 }],
    },
    {
      ...base,
      id: 'demo-106',
      number: 'DEMO-106',
      city: 'Bucaramanga',
      sellerId: null,
      sellerName: null,
      status: 'in_house',
      offerExpiresAt: null,
      searchExpiresAt: now - minute,
      totalCop: 320000,
      lines: [{ sku: 'DEMO-003', name: 'Referencia de demostración C', quantity: 6 }],
    },
  ];
}
