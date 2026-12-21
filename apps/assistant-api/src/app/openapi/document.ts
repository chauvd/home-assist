import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { type DiscoveryService, MetadataScanner } from '@nestjs/core';
import { apiPrefix } from '../http';
import {
  components,
  operation,
  operationKey,
  type OperationId,
} from './operations';

type Paths = Record<string, Record<string, ReturnType<typeof operation>>>;
export function documentFor(discovery: DiscoveryService) {
  const paths: Paths = {};
  const scanner = new MetadataScanner();
  const ids = new Set<OperationId>();
  for (const { metatype } of discovery.getControllers()) {
    if (!metatype) continue;
    const prefix: string = Reflect.getMetadata(PATH_METADATA, metatype);
    const prototype = metatype.prototype;
    for (const name of scanner.getAllMethodNames(prototype)) {
      const handler = prototype[name];
      const method: RequestMethod | undefined = Reflect.getMetadata(
        METHOD_METADATA,
        handler,
      );
      if (method === undefined) continue;
      const route: string = Reflect.getMetadata(PATH_METADATA, handler);
      const path =
        '/' +
        [apiPrefix, prefix, route]
          .flatMap((segment) => segment.split('/'))
          .filter(Boolean)
          .join('/')
          .replace(/:(\w+)/g, '{$1}');
      const verb = RequestMethod[method].toLowerCase();
      const id: OperationId | undefined = Reflect.getMetadata(
        operationKey,
        handler,
      );
      if (!id || ids.has(id))
        throw new Error('Missing or duplicate API documentation for ' + path);
      ids.add(id);
      paths[path] ??= {};
      paths[path][verb] = operation(id);
    }
  }
  return {
    openapi: '3.0.3',
    info: {
      title: 'Home Assist API',
      version: '1.0.0',
      description:
        'Local assistant HTTP endpoints. Home reads and agent turns require a reader key. Actions require a separate writer key.',
    },
    paths,
    components,
  };
}
export type ApiDocument = ReturnType<typeof documentFor>;
