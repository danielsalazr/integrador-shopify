import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import { IsObject, Matches } from "class-validator";
import { LocalEnvironmentGuard } from "../../common/local-environment.guard";
import { AuthGuard, CurrentPrincipal } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { SiesaOrdersService } from "./siesa-orders.service";

export class PreviewSiesaOrderDto {
  @Matches(/^[a-zA-Z0-9:_-]{1,120}$/) sourceKey!: string;
  @IsObject() payload!: object;
}
export class ExecuteSiesaOrderDto {
  @Matches(/^[a-zA-Z0-9_-]{1,20}$/) confirmedReference!: string;
}
@Controller("operations/siesa-orders")
@UseGuards(LocalEnvironmentGuard, AuthGuard)
export class SiesaOrdersController {
  constructor(private readonly orders: SiesaOrdersService) {}
  @Post("preview") preview(@CurrentPrincipal() user: Principal, @Body() input: PreviewSiesaOrderDto) {
    return this.orders.preview(user, input.sourceKey, input.payload);
  }
  @Get(":id") detail(@CurrentPrincipal() user: Principal, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.orders.detail(user, id);
  }
  @Post(":id/execute") execute(@CurrentPrincipal() user: Principal, @Param("id", new ParseUUIDPipe()) id: string, @Body() input: ExecuteSiesaOrderDto) {
    return this.orders.execute(user, id, input.confirmedReference);
  }
}
