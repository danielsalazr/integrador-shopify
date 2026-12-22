import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from "@nestjs/common";
import { LocalEnvironmentGuard } from "../../common/local-environment.guard";
import { AuthGuard, CurrentPrincipal } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { CheckSellerHistoryDto, CreateSellerDto, LinkSellerCustomerDto } from "./seller.dto";
import { SellerService } from "./seller.service";
@Controller("operations/sellers")
@UseGuards(LocalEnvironmentGuard, AuthGuard)
export class SellerController {
  constructor(private readonly sellers: SellerService) {}
  @Get() list(@CurrentPrincipal() user: Principal) { return this.sellers.list(user); }
  @Post() create(@CurrentPrincipal() user: Principal, @Body() input: CreateSellerDto) { return this.sellers.create(user, input); }
  @Post(":sellerId/customer") @HttpCode(200)
  link(@CurrentPrincipal() user: Principal, @Param("sellerId") id: string, @Body() input: LinkSellerCustomerDto) {
    return this.sellers.linkCustomer(user, id, input.customerNit);
  }
  @Post(":sellerId/history-check") @HttpCode(200)
  check(@CurrentPrincipal() user: Principal, @Param("sellerId") id: string, @Body() input: CheckSellerHistoryDto) {
    return this.sellers.checkHistory(user, id, input.itemId);
  }
}
