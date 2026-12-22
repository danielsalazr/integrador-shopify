export type OrderStatus = 'searching' | 'offered' | 'accepted' | 'dispatched' | 'in_house';

export interface OrderLine {
  sku: string;
  name: string;
  quantity: number;
}

// Modelo interno: no es un contrato de Shopify ni de Conecta.
export interface DeliveryOrder {
  id: string;
  number: string;
  city: string;
  sellerId: string | null;
  sellerName: string | null;
  status: OrderStatus;
  offerExpiresAt: number | null;
  offerId?: string | null;
  searchExpiresAt: number;
  totalCop: number;
  lines: OrderLine[];
  tracking?: string;
  shipmentStatus?: 'draft' | 'confirmed' | null;
  hasShipmentPhoto?: boolean;
  fulfillmentOwner?: 'pending' | 'seller' | 'eka';
}

export function isOfferActive(order: DeliveryOrder, sellerId: string, now: number): boolean {
  return (
    order.status === 'offered' &&
    order.sellerId === sellerId &&
    order.offerExpiresAt !== null &&
    now < order.offerExpiresAt &&
    now < order.searchExpiresAt
  );
}

export function remainingTime(expiresAt: number, now: number): string {
  const seconds = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  return `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

export function statusLabel(order: DeliveryOrder, now: number): string {
  switch (order.status) {
    case 'searching':
      return 'Buscando candidato';
    case 'offered':
      return now >= Math.min(order.offerExpiresAt ?? 0, order.searchExpiresAt)
        ? 'Oferta vencida'
        : 'Esperando aceptación';
    case 'accepted':
      return 'Por despachar';
    case 'dispatched':
      return 'Despachado';
    case 'in_house':
      return 'Atención propia';
  }
}
