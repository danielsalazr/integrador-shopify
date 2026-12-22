import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from "@nestjs/common";
import { IsBoolean, IsIn, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength } from "class-validator";
import { AuthGuard, CurrentPrincipal } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { LocalEnvironmentGuard } from "../../common/local-environment.guard";
import { PurchaseConfig } from "./purchase.policy";
import { PurchasesService } from "./purchases.service";

class PurchaseSettingsDto {
  @Matches(/^\d{1,3}(\.\d{1,2})?$/) discountPercent!: string;
  @IsBoolean() enabled!: boolean;
}
class PurchaseSourceDto {
  @IsUUID() orderId!: string;
  @IsUUID() saleAttemptId!: string;
  @IsObject() config!: PurchaseConfig;
}
class PurchaseExecuteDto { @Matches(/^[A-Za-z0-9_-]{1,15}$/) reference!: string; }
class PurchaseVerifyDto { @Matches(/^[A-Za-z0-9-]{1,40}$/) document!: string; }
class PurchaseReviseDto {
  @IsIn([7, 9, 10]) headerVersion!: 7 | 9 | 10;
  @IsBoolean() confirmedNoDocument!: boolean;
  @IsOptional() @IsString() @MaxLength(15) requesterCode?: string;
  @IsOptional() @IsString() @MaxLength(3) paymentTerms?: string;
  @IsOptional() @Matches(/^[A-Za-z0-9]{1,5}$/) warehouse?: string;
  @IsOptional() @Matches(/^\d{8}$/) documentDate?: string;
}

@Controller("operations/seller-purchases")
@UseGuards(LocalEnvironmentGuard, AuthGuard)
export class PurchasesController {
  constructor(private readonly purchases: PurchasesService) {}
  @Get() overview(@CurrentPrincipal() user: Principal) { return this.purchases.overview(user); }
  @Put("settings") configure(@CurrentPrincipal() user: Principal, @Body() body: PurchaseSettingsDto) {
    return this.purchases.configure(user, body.discountPercent, body.enabled);
  }
  @Post("sources") source(@CurrentPrincipal() user: Principal, @Body() body: PurchaseSourceDto) {
    return this.purchases.registerSource(user, body.orderId, body.saleAttemptId, body.config);
  }
  @Post("orders/:id/preview") preview(@CurrentPrincipal() user: Principal, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.purchases.preview(user, id);
  }
  @Get("jobs/:id") detail(@CurrentPrincipal() user: Principal, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.purchases.detail(user, id);
  }
  @Post("jobs/:id/execute-qa") execute(@CurrentPrincipal() user: Principal, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: PurchaseExecuteDto) {
    return this.purchases.execute(user, id, body.reference);
  }
  @Post("jobs/:id/verify") verify(@CurrentPrincipal() user: Principal, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: PurchaseVerifyDto) {
    return this.purchases.verify(user, id, body.document);
  }
  @Post("jobs/:id/revise-qa") revise(@CurrentPrincipal() user: Principal, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: PurchaseReviseDto) {
    return this.purchases.reviseQa(user, id, body);
  }
}
