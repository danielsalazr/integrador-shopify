import { Body,Controller,Get,Param,ParseUUIDPipe,Post,UseGuards } from '@nestjs/common';
import { Matches } from 'class-validator';
import { LocalEnvironmentGuard } from '../../common/local-environment.guard';
import { AuthGuard,CurrentPrincipal } from '../auth/auth.guard';
import { Principal } from '../auth/auth.types';
import { OrderReviewService } from './order-review.service';
export class CaptureShopifyOrderDto {@Matches(/^gid:\/\/shopify\/Order\/\d+$/) orderId!:string;}
@Controller('operations/shopify-orders') @UseGuards(LocalEnvironmentGuard,AuthGuard)
export class OrderReviewController {
  constructor(private readonly review:OrderReviewService){}
  @Get() overview(@CurrentPrincipal() user:Principal){return this.review.overview(user);}
  @Get('recent') recent(@CurrentPrincipal() user:Principal){return this.review.recent(user);}
  @Post('capture') capture(@CurrentPrincipal() user:Principal,@Body() input:CaptureShopifyOrderDto){return this.review.capture(user,input.orderId);}
  @Get('snapshots/:id') snapshot(@CurrentPrincipal() user:Principal,@Param('id',new ParseUUIDPipe()) id:string){return this.review.snapshot(user,id);}
  @Post('snapshots/:id/evaluate') evaluate(@CurrentPrincipal() user:Principal,@Param('id',new ParseUUIDPipe()) id:string){return this.review.evaluate(user,id);}
  @Post('snapshots/:id/start') start(@CurrentPrincipal() user:Principal,@Param('id',new ParseUUIDPipe()) id:string){return this.review.start(user,id);}
  @Get('reviews/:id') detail(@CurrentPrincipal() user:Principal,@Param('id',new ParseUUIDPipe()) id:string){return this.review.detail(user,id);}
}
