import { IntakeController, ShopifyWebhookController } from './modules/order-intake/intake.controller';
import { IntakeService } from './modules/order-intake/intake.service';
import { Module } from "@nestjs/common";
import { Database } from "./database/database";
import { DispatchController } from "./modules/dispatch/dispatch.controller";
import { DispatchService } from "./modules/dispatch/dispatch.service";
import { DispatchWorker } from "./workers/dispatch.worker";
import { LocalEnvironmentGuard } from "./common/local-environment.guard";
import { AuthGuard } from "./modules/auth/auth.guard";
import { AuthController } from "./modules/auth/auth.controller";
import { AuthService } from "./modules/auth/auth.service";
import { ShipmentController } from "./modules/shipments/shipment.controller";
import { ShipmentService } from "./modules/shipments/shipment.service";
import { SellerController } from "./modules/sellers/seller.controller";
import { SellerService } from "./modules/sellers/seller.service";
import { ErpHistoryClient } from "./integrations/erp-history/erp-history.client";
import { SimulationController } from "./modules/simulation/simulation.controller";
import { SimulationService } from "./modules/simulation/simulation.service";
import { CatalogController } from "./modules/catalog/catalog.controller";
import { CatalogService } from "./modules/catalog/catalog.service";
import { ErpCatalogClient } from "./integrations/erp-catalog/erp-catalog.client";
import { ShopifyCatalogClient } from "./integrations/shopify/shopify-catalog.client";
import { CatalogWorker } from "./workers/catalog.worker";
import { InventoryController } from './modules/inventory/inventory.controller';
import { InventoryService } from './modules/inventory/inventory.service';
import { InventoryWorker } from './workers/inventory.worker';
import { ErpInventoryClient } from './integrations/erp-inventory/erp-inventory.client';
import { ShopifyInventoryClient } from './integrations/shopify/shopify-inventory.client';
import { ShopifyOrdersClient } from './integrations/shopify/shopify-orders.client';
import { OrderReviewController } from './modules/order-review/order-review.controller';
import { OrderReviewService } from './modules/order-review/order-review.service';
import { SiesaOrdersController } from './modules/siesa-orders/siesa-orders.controller';
import { SiesaOrdersService } from './modules/siesa-orders/siesa-orders.service';
import { ConektaOrdersClient } from './integrations/conekta/conekta-orders.client';
import { PurchasesController } from './modules/purchases/purchases.controller';
import { PurchasesService } from './modules/purchases/purchases.service';
import { PurchasesWorker } from './workers/purchases.worker';
import { ErpPurchasesClient } from './integrations/erp-purchases/erp-purchases.client';
import { ReceiptsController } from './modules/purchase-receipts/receipts.controller';
import { ReceiptsService } from './modules/purchase-receipts/receipts.service';
import { ConektaReceiptsClient } from './integrations/conekta/conekta-receipts.client';
import { OutboundController } from './modules/siesa-outbound/outbound.controller';
import { OutboundService } from './modules/siesa-outbound/outbound.service';
import { ConektaOutboundClient } from './integrations/conekta/conekta-outbound.client';
import { EkaOrdersController } from './modules/eka-orders/eka-orders.controller';
import { EkaOrdersService } from './modules/eka-orders/eka-orders.service';
import { ConektaEkaOrdersClient } from './integrations/conekta/conekta-eka-orders.client';
import { EkaOrdersWorker } from './workers/eka-orders.worker';

@Module({
  controllers: [IntakeController, ShopifyWebhookController, DispatchController, AuthController, ShipmentController, SellerController, SimulationController, CatalogController, InventoryController, OrderReviewController, SiesaOrdersController, PurchasesController, ReceiptsController, OutboundController, EkaOrdersController],
  providers: [
    Database,
    IntakeService,
    DispatchService,
    DispatchWorker,
    LocalEnvironmentGuard,
    AuthGuard,
    AuthService,
    ShipmentService,
    SellerService,
    SimulationService,
    CatalogService,
    CatalogWorker,
    InventoryService,
    InventoryWorker,
    OrderReviewService,
    SiesaOrdersService,
    PurchasesService,
    PurchasesWorker,
    ReceiptsService,
    OutboundService,
    EkaOrdersService,
    EkaOrdersWorker,
    { provide: ConektaEkaOrdersClient, useFactory: () => new ConektaEkaOrdersClient() },
    { provide: ConektaOutboundClient, useFactory: () => new ConektaOutboundClient() },
    { provide: ConektaReceiptsClient, useFactory: () => new ConektaReceiptsClient() },
    { provide: ErpPurchasesClient, useFactory: () => new ErpPurchasesClient() },
    { provide: ConektaOrdersClient, useFactory: () => new ConektaOrdersClient() },
    { provide: ShopifyOrdersClient, useFactory:(catalog:ShopifyCatalogClient)=>new ShopifyOrdersClient(catalog),inject:[ShopifyCatalogClient] },
    { provide: ErpInventoryClient, useFactory: () => new ErpInventoryClient(process.env.ERP_INVENTORY_BASE_URL || process.env.ERP_HISTORY_BASE_URL) },
    { provide: ShopifyInventoryClient, useFactory: (catalog:ShopifyCatalogClient) => new ShopifyInventoryClient(catalog), inject:[ShopifyCatalogClient] },
    { provide: ErpCatalogClient, useFactory: () => new ErpCatalogClient(process.env.ERP_HISTORY_BASE_URL) },
    { provide: ShopifyCatalogClient, useFactory: () => new ShopifyCatalogClient() },
    { provide: ErpHistoryClient, useFactory: () => new ErpHistoryClient(process.env.ERP_HISTORY_BASE_URL) },
  ],
})
export class AppModule {}
