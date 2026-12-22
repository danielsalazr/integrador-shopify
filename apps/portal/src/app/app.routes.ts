import { Routes } from '@angular/router';
import { guestGuard, homeGuard, roleGuard } from './core/auth/auth.guard';
export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [homeGuard],
    loadComponent: () => import('./shared/not-found.page').then((m) => m.NotFoundPage),
  },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'seller/opportunities',
    canActivate: [roleGuard('seller')],
    loadComponent: () => import('./features/seller/seller.page').then((m) => m.SellerPage),
    data: { view: 'opportunities' },
  },
  {
    path: 'seller/orders',
    canActivate: [roleGuard('seller')],
    loadComponent: () => import('./features/seller/seller.page').then((m) => m.SellerPage),
    data: { view: 'orders' },
  },
  {
    path: 'seller/history',
    canActivate: [roleGuard('seller')],
    loadComponent: () => import('./features/seller/seller.page').then((m) => m.SellerPage),
    data: { view: 'history' },
  },
  {
    path: 'operations/catalog',
    canActivate: [roleGuard('operations')],
    loadComponent: () => import('./features/catalog/catalog.page').then((m) => m.CatalogPage),
  },
  {
    path: 'operations/shopify-orders',
    canActivate: [roleGuard('operations')],
    loadComponent: () => import('./features/order-review/order-review.page').then((m) => m.OrderReviewPage),
  },
  {
    path: 'operations/inventory',
    canActivate: [roleGuard('operations')],
    loadComponent: () => import('./features/inventory/inventory.page').then((m) => m.InventoryPage),
  },
  {
    path: 'operations/purchases',
    canActivate: [roleGuard('operations')],
    loadComponent: () => import('./features/purchases/purchases.page').then((m) => m.PurchasesPage),
  },
  {
    path: 'operations/eka-orders',
    canActivate: [roleGuard('operations')],
    loadComponent: () => import('./features/eka-orders/eka-orders.page').then((m) => m.EkaOrdersPage),
  },
  {
    path: 'operations/simulation',
    canActivate: [roleGuard('operations')],
    loadComponent: () => import('./features/simulation/simulation.page').then((m) => m.SimulationPage),
  },
  {
    path: 'operations/sellers',
    canActivate: [roleGuard('operations')],
    loadComponent: () => import('./features/sellers/sellers.page').then((m) => m.SellersPage),
  },
  {
    path: 'operations/orders',
    canActivate: [roleGuard('operations')],
    loadComponent: () =>
      import('./features/operations/operations.page').then((m) => m.OperationsPage),
  },
  {
    path: 'seller/orders/:orderId',
    canActivate: [roleGuard('seller')],
    loadComponent: () => import('./features/shipments/shipment.page').then((m) => m.ShipmentPage),
  },
  {
    path: 'operations/orders/:orderId',
    canActivate: [roleGuard('operations')],
    loadComponent: () => import('./features/shipments/shipment.page').then((m) => m.ShipmentPage),
  },
  {
    path: '**',
    loadComponent: () => import('./shared/not-found.page').then((m) => m.NotFoundPage),
  },
];
