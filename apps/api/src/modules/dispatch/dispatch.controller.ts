import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from "@nestjs/common";
import { LocalEnvironmentGuard } from "../../common/local-environment.guard";
import {
  AuthGuard,
  CurrentPrincipal,
  requireOperations,
  requireSeller,
} from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { CreateDemoOrderDto } from "./create-demo-order.dto";
import { DispatchService } from "./dispatch.service";

@Controller()
@UseGuards(LocalEnvironmentGuard, AuthGuard)
export class DispatchController {
  constructor(private readonly dispatch: DispatchService) {}

  @Get("seller/orders")
  sellerOrders(@CurrentPrincipal() actor: Principal) {
    return this.dispatch.snapshot(requireSeller(actor));
  }

  @Get("operations/orders")
  operationOrders(@CurrentPrincipal() actor: Principal) {
    requireOperations(actor);
    return this.dispatch.snapshot();
  }

  @Post("seller/offers/:offerId/accept")
  @HttpCode(200)
  async accept(
    @CurrentPrincipal() actor: Principal,
    @Param("offerId", new ParseUUIDPipe()) offerId: string,
  ) {
    const result = await this.dispatch.acceptOffer(
      offerId,
      requireSeller(actor),
      actor.id,
    );
    if (!result.accepted)
      throw new ConflictException(
        "La oferta ya no está vigente o no corresponde al seller.",
      );
    return result;
  }

  @Post("demo/orders")
  create(
    @CurrentPrincipal() actor: Principal,
    @Body() input: CreateDemoOrderDto,
  ) {
    requireOperations(actor);
    return this.dispatch.createDemoOrder(input, actor.id);
  }
}
