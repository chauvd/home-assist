import { ApiOperation } from './openapi/operations';
import { Controller, Get, Header } from '@nestjs/common';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @ApiOperation('index')
  @Header(
    'Link',
    '</api/openapi.json>; rel="service-desc"; type="application/json", </api/docs>; rel="service-doc"; type="text/html"',
  )
  @Get()
  getData() {
    return this.appService.getData();
  }
}
