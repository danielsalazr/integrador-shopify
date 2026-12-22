import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
export interface CatalogEntry {
  id: string; itemId: number; state: string; message: string; productId: string | null; operation?: 'create' | 'identity_upgrade';
  plan: { title: string; handle: string; unitCode: string; capturedAt: string; priceList: string; variants: { sku: string; extension1Code: string; extension2Code: string; colorName?: string; barcode: string; price: string }[] } | null;
}
export interface CatalogBatch { id: string; domain: string | null; priceList: string; createdAt: string; entries: CatalogEntry[]; }
export interface CatalogOverview { configured: boolean; domain: string | null; apiVersion: string; batches: { id: string; domain: string | null; priceList: string; createdAt: string }[]; }
export interface ShopConnection { id: string; name: string; domain: string; currency: string; development: boolean; canRead: boolean; canWrite: boolean; }
@Injectable({ providedIn: 'root' })
export class CatalogApi {
  private readonly http = inject(HttpClient);
  overview() { return firstValueFrom(this.http.get<CatalogOverview>('/api/operations/catalog')); }
  connection() { return firstValueFrom(this.http.post<ShopConnection>('/api/operations/catalog/connection', {})); }
  preview(value: { registrationId: string; itemIds: number[]; priceList: string; operation?: string }) { return firstValueFrom(this.http.post<CatalogBatch>('/api/operations/catalog/preview', value)); }
  detail(id: string) { return firstValueFrom(this.http.get<CatalogBatch>(`/api/operations/catalog/batches/${id}`)); }
  execute(id: string, entryIds: string[], confirmedDomain: string) { return firstValueFrom(this.http.post<CatalogBatch>(`/api/operations/catalog/batches/${id}/execute`, { entryIds, confirmedDomain })); }
  reconcile(id: string) { return firstValueFrom(this.http.post<CatalogBatch>(`/api/operations/catalog/entries/${id}/reconcile`, {})); }
}
