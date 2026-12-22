import { Body, Controller, Get, Headers, HttpCode, Post, RawBodyRequest, Req, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn } from 'class-validator';
import { Request } from 'express';
import { LocalEnvironmentGuard } from '../../common/local-environment.guard';
import { AuthGuard, CurrentPrincipal } from '../auth/auth.guard';
import { Principal } from '../auth/auth.types';
import { IntakeService } from './intake.service';
class IntakeSettingsDto { @IsBoolean() enabled!: boolean; @IsIn([5,10]) intervalMinutes!: number; }
@Controller('operations/order-intake') @UseGuards(LocalEnvironmentGuard,AuthGuard)
export class IntakeController {
  constructor(private readonly intake: IntakeService) {}
  @Get() overview(@CurrentPrincipal() user: Principal) { return this.intake.overview(user); }
  @Post('settings') configure(@CurrentPrincipal() user: Principal,@Body() input: IntakeSettingsDto) { return this.intake.configure(user,input.enabled,input.intervalMinutes); }
  @Post('rescan') rescan(@CurrentPrincipal() user: Principal) { return this.intake.rescan(user); }
}
@Controller('webhooks/shopify')
export class ShopifyWebhookController {
  constructor(private readonly intake: IntakeService) {}
  @Post('orders-paid') @HttpCode(200)
  receive(@Req() request: RawBodyRequest<Request>,@Headers('x-shopify-hmac-sha256') signature = '',@Headers('x-shopify-shop-domain') domain = '',@Headers('x-shopify-topic') topic = '',@Headers('x-shopify-webhook-id') eventId = '') {
    return this.intake.receive(request.rawBody,signature,domain,topic,eventId);
  }
}
