import { Controller, Get, Header, Inject } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { documentFor, type ApiDocument } from './document';
import { ApiOperation } from './operations';
import { renderReference } from './reference';

@Controller()
export class OpenApiController {
  private document?: ApiDocument;
  constructor(
    @Inject(DiscoveryService) private readonly discovery: DiscoveryService,
  ) {}
  @Get('openapi.json')
  @ApiOperation('openapi')
  specification() {
    return (this.document ??= documentFor(this.discovery));
  }
  @Get('docs')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  )
  @ApiOperation('docs')
  reference() {
    return renderReference(this.specification());
  }
}
