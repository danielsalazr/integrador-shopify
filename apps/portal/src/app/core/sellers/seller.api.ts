import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
export interface SellerRecord {
  id: string; name: string; active: boolean; hasCustomerIdentity: boolean; maskedCustomerNit: string | null;
}
export interface SellerHistoryResult {
  variants: { itemId: number; extension1Code: string; extension2Code: string }[];
  coverage: 'partial'; limitReached: boolean;
  scope: { company: string; operationCenter: string; months: number; top: number };
}
@Injectable({ providedIn: 'root' })
export class SellerApi {
  private readonly http = inject(HttpClient);
  list() { return firstValueFrom(this.http.get<SellerRecord[]>('/api/operations/sellers')); }
  create(input: { registrationId: string; name: string; customerNit: string }) {
    return firstValueFrom(this.http.post('/api/operations/sellers', input));
  }
  link(id: string, customerNit: string) {
    return firstValueFrom(this.http.post(`/api/operations/sellers/${encodeURIComponent(id)}/customer`, { customerNit }));
  }
  check(id: string, itemId: number) {
    return firstValueFrom(this.http.post<SellerHistoryResult>(`/api/operations/sellers/${encodeURIComponent(id)}/history-check`, { itemId }));
  }
}
