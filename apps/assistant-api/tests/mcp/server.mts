import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { createLampServer } from './lamp.mts';

// stdout belongs to MCP. Diagnostic messages would go to stderr.
await createLampServer().connect(new StdioServerTransport());
