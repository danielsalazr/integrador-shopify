import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import { IsArray, IsBoolean, IsObject, IsUUID, Matches } from "class-validator";
import { LocalEnvironmentGuard } from "../../common/local-environment.guard";
import { AuthGuard, CurrentPrincipal } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { ReceiptConfig, VerifiedReceiptLine } from "./receipt.policy";
import { ReceiptsService } from "./receipts.service";

class PreviewDto {
  @IsUUID() purchaseJobId!: string;
  @IsObject() config!: ReceiptConfig;
  @IsArray() lines!: VerifiedReceiptLine[];
  @IsBoolean() confirmedPurchaseAndPricing!: boolean;
}
class ExecuteDto { @Matches(/^[A-Za-z0-9_-]{1,12}$/) reference!: string; }
class VerifyDto { @Matches(/^[A-Za-z0-9-]{1,20}$/) document!: string; }

@Controller("operations/purchase-receipts")
@UseGuards(LocalEnvironmentGuard, AuthGuard)
export class ReceiptsController {
  constructor(private readonly receipts: ReceiptsService) {}
  @Get() overview(@CurrentPrincipal() user: Principal) { return this.receipts.overview(user); }
  @Post("preview") preview(@CurrentPrincipal() user: Principal, @Body() body: PreviewDto) { return this.receipts.preview(user, body); }
  @Get(":id") detail(@CurrentPrincipal() user: Principal, @Param("id", new ParseUUIDPipe()) id: string) { return this.receipts.detail(user, id); }
  @Post(":id/execute-qa") execute(@CurrentPrincipal() user: Principal, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: ExecuteDto) {
    return this.receipts.execute(user, id, body.reference);
  }
  @Post(":id/verify") verify(@CurrentPrincipal() user: Principal, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: VerifyDto) {
    return this.receipts.verify(user, id, body.document);
  }
}
