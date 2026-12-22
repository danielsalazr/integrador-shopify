import { inject,Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
export interface InventorySettings { revision:number;warehouse_group:string;location_id:string|null;quantity_rule:string;und_confirmed:boolean;missing_as_zero:boolean;enabled:boolean;interval_minutes:number;next_run_at:string; }
export interface InventoryEntry { id:string;mapping:{sku:string;itemId:number;extension2Code:string;unitCode:string};source:{warehouse:string;stock:number|string;committed:number|string;outstanding:number|string}[];desired:number|null;expected:number|null;state:string;message:string; }
export interface InventoryRun {id:string;state:string;message:string|null;captured_at:string;source_rows:number;warehouses:string[];settings:InventorySettings;entries:InventoryEntry[];}
export interface InventoryOverview {settings:InventorySettings;domain:string|null;runs:InventoryRun[];}
export interface InventoryLocation {id:string;name:string;}
@Injectable({providedIn:'root'})
export class InventoryApi {
  private readonly http=inject(HttpClient);private readonly base='/api/operations/inventory';
  overview(){return firstValueFrom(this.http.get<InventoryOverview>(this.base));}
  locations(){return firstValueFrom(this.http.get<InventoryLocation[]>(`${this.base}/locations`));}
  configure(value:object){return firstValueFrom(this.http.post<InventoryOverview>(`${this.base}/settings`,value));}
  preview(registrationId:string){return firstValueFrom(this.http.post<InventoryRun>(`${this.base}/preview`,{registrationId}));}
  detail(id:string){return firstValueFrom(this.http.get<InventoryRun>(`${this.base}/runs/${id}`));}
  execute(id:string,confirmedDomain:string){return firstValueFrom(this.http.post<InventoryRun>(`${this.base}/runs/${id}/execute`,{confirmedDomain}));}
  reconcile(id:string){return firstValueFrom(this.http.post<InventoryRun>(`${this.base}/runs/${id}/reconcile`,{}));}
}
