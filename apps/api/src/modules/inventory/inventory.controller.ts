import { Body,Controller,Get,HttpCode,Param,ParseUUIDPipe,Post,UseGuards } from '@nestjs/common';
import { LocalEnvironmentGuard } from '../../common/local-environment.guard';
import { AuthGuard,CurrentPrincipal } from '../auth/auth.guard';
import { Principal } from '../auth/auth.types';
import { InventoryService } from './inventory.service';
import { InventoryExecuteDto,InventoryPreviewDto,InventorySettingsDto } from './inventory.dto';
@Controller('operations/inventory') @UseGuards(LocalEnvironmentGuard,AuthGuard)
export class InventoryController {
  constructor(private readonly inventory:InventoryService){}
  @Get() overview(@CurrentPrincipal() user:Principal){return this.inventory.overview(user);}
  @Get('locations') locations(@CurrentPrincipal() user:Principal){return this.inventory.locations(user);}
  @Post('settings') @HttpCode(200) settings(@CurrentPrincipal() user:Principal,@Body() input:InventorySettingsDto){return this.inventory.configure(user,input);}
  @Post('preview') preview(@CurrentPrincipal() user:Principal,@Body() input:InventoryPreviewDto){return this.inventory.preview(user,input.registrationId);}
  @Get('runs/:id') detail(@CurrentPrincipal() user:Principal,@Param('id',new ParseUUIDPipe()) id:string){return this.inventory.detail(user,id);}
  @Post('runs/:id/execute') @HttpCode(200) execute(@CurrentPrincipal() user:Principal,@Param('id',new ParseUUIDPipe()) id:string,@Body() input:InventoryExecuteDto){return this.inventory.execute(user,id,input.confirmedDomain);}
  @Post('runs/:id/reconcile') @HttpCode(200) reconcile(@CurrentPrincipal() user:Principal,@Param('id',new ParseUUIDPipe()) id:string){return this.inventory.reconcile(user,id);}
}
