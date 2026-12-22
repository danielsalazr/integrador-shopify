import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import { LocalEnvironmentGuard } from "../../common/local-environment.guard";
import { AuthGuard, CurrentPrincipal } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { CatalogService } from "./catalog.service";
import { ExecuteCatalogDto, PreviewCatalogDto } from "./catalog.dto";
@Controller("operations/catalog") @UseGuards(LocalEnvironmentGuard, AuthGuard)
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}
  @Get() overview(@CurrentPrincipal() user: Principal) { return this.catalog.overview(user); }
  @Post("connection") @HttpCode(200) connection(@CurrentPrincipal() user: Principal) { return this.catalog.connection(user); }
  @Post("preview") preview(@CurrentPrincipal() user: Principal, @Body() input: PreviewCatalogDto) { return this.catalog.preview(user, input); }
  @Get("batches/:id") detail(@CurrentPrincipal() user: Principal, @Param("id", new ParseUUIDPipe()) id: string) { return this.catalog.detail(user, id); }
  @Post("batches/:id/execute") @HttpCode(200) execute(@CurrentPrincipal() user: Principal, @Param("id", new ParseUUIDPipe()) id: string, @Body() input: ExecuteCatalogDto) { return this.catalog.execute(user, id, input); }
  @Post("entries/:id/reconcile") @HttpCode(200) reconcile(@CurrentPrincipal() user: Principal, @Param("id", new ParseUUIDPipe()) id: string) { return this.catalog.reconcile(user, id); }
}
