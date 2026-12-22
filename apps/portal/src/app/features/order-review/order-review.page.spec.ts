import { registerLocaleData } from '@angular/common';
import localeCo from '@angular/common/locales/es-CO';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting,HttpTestingController } from '@angular/common/http/testing';
import { afterEach,describe,it,expect } from 'vitest';
import { OrderReviewPage } from './order-review.page';
registerLocaleData(localeCo);
describe('Pedidos Shopify y evidencia histórica',()=>{
  afterEach(()=>TestBed.resetTestingModule());
  it('consulta pedidos al solicitarlo y explica la confirmación del seller',async()=>{
    TestBed.configureTestingModule({imports:[OrderReviewPage],providers:[provideHttpClient(),provideHttpClientTesting()]});const fixture=TestBed.createComponent(OrderReviewPage),http=TestBed.inject(HttpTestingController);
    http.expectOne('/api/operations/shopify-orders').flush({snapshots:[],reviews:[],domain:'test.myshopify.com'});await Promise.resolve();http.expectOne('/api/operations/sellers').flush([]);await fixture.whenStable();fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Cada seller confirma su disponibilidad');http.expectNone('/api/operations/shopify-orders/recent');
    const pending=fixture.componentInstance.load();http.expectOne('/api/operations/shopify-orders/recent').flush({orders:[{id:'order-1',name:'#TEST',createdAt:new Date().toISOString()}]});await pending;expect(fixture.componentInstance.recent().length).toBe(1);http.verify();
  });
});
