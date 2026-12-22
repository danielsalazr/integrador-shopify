import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
export interface ReferenceMapping { id: string; sku: string; itemId: number; extension1Code: string; extension2Code: string; unitCode: string | null; }
export interface SimulationOverview {
  mappings: ReferenceMapping[];
  orders: { id: string; number: string }[];
  histories: { id: string; sellerId: string; sellerName: string; capturedAt: string; variantCount: number; sourceHash: string }[];
  evaluations: { id: string; outcome: string; createdAt: string; orderNumber: string; sellerName: string }[];
}
export interface SimulationResult {
  id: string; createdAt: string; outcome: 'candidate' | 'missing_references' | 'incomplete';
  order: { id: string; number: string }; seller: { id: string; name: string };
  history: { id: string; sourceHash: string; capturedAt: string; variantCount: number; source: string } | null;
  scope: { company: string; operationCenter: string; months: number }; warnings: string[];
  lines: { sku: string; quantity: number; mapping: ReferenceMapping | null; status: string }[];
  assignmentChanged: false;
}
@Injectable({ providedIn: 'root' })
export class SimulationApi {
  private readonly http = inject(HttpClient);
  overview() { return firstValueFrom(this.http.get<SimulationOverview>('/api/operations/simulation')); }
  map(value: Omit<ReferenceMapping, 'id' | 'unitCode'> & { unitCode?: string }) { return firstValueFrom(this.http.post('/api/operations/simulation/mappings', value)); }
  importHistory(sellerId: string, file: File) {
    const form = new FormData(); form.append('history', file);
    return firstValueFrom(this.http.post(`/api/operations/simulation/histories/${encodeURIComponent(sellerId)}`, form));
  }
  evaluate(value: { orderId: string; sellerId: string; historyId?: string }) { return firstValueFrom(this.http.post<SimulationResult>('/api/operations/simulation/evaluate', value)); }
  detail(id: string) { return firstValueFrom(this.http.get<SimulationResult>(`/api/operations/simulation/evaluations/${encodeURIComponent(id)}`)); }
}
