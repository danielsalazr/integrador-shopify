import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
export interface ShipmentDetail {
  order: {
    id: string;
    number: string;
    city: string;
    status: 'searching' | 'assigned' | 'in_house' | 'dispatched';
    sellerName: string | null;
  };
  shipment: {
    status: 'none' | 'draft' | 'confirmed';
    version: number;
    carrier: string;
    trackingNumber: string;
    notes: string;
    hasPhoto: boolean;
    photoUrl: string | null;
    updatedAt: number | null;
    confirmedAt: number | null;
  };
  lines: { id: string; sku: string; name: string; quantity: number; dispatchedQuantity: number }[];
  canEdit: boolean;
  requirements: { carrier: boolean; trackingNumber: boolean; photo: boolean };
}
export interface ShipmentDraft {
  version: number;
  carrier: string;
  trackingNumber: string;
  notes: string;
  lines: { lineId: string; quantity: number }[];
}
@Injectable({ providedIn: 'root' })
export class ShipmentApi {
  private readonly http = inject(HttpClient);
  detail(orderId: string) {
    return firstValueFrom(this.http.get<ShipmentDetail>(`/api/orders/${orderId}/shipment`));
  }
  save(orderId: string, draft: ShipmentDraft) {
    return firstValueFrom(this.http.post(`/api/orders/${orderId}/shipment/draft`, draft));
  }
  upload(orderId: string, version: number, file: File) {
    const body = new FormData();
    body.append('version', String(version));
    body.append('photo', file);
    return firstValueFrom(this.http.post(`/api/orders/${orderId}/shipment/photo`, body));
  }
  confirm(orderId: string, version: number) {
    return firstValueFrom(this.http.post(`/api/orders/${orderId}/shipment/confirm`, { version }));
  }
}
