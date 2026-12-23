import { chooseRead, readSubject } from '../../src/app/agent/read-selection';
import { expect, it, vi } from 'vitest';
import { haosRead, contextState } from '../../src/app/mcp/haos';

const id = 'light.desk';
const header =
  'Live Context: An overview of the areas and the devices in this smart home:\n';
const row = "- names: Desk\n  domain: light\n  state: 'on'\n";
const envelope = (yaml: string) => JSON.stringify({ result: header + yaml });

function fixture() {
  const inputSchema = {
    type: 'object' as const,
    properties: {
      name: { type: 'string', description: 'filter' },
      area: { type: 'string' },
      domain: {
        anyOf: [
          { type: 'string' },
          { type: 'array', items: { type: 'string' } },
        ] satisfies [unknown, unknown],
      },
    },
  };
  const tool = {
    name: 'homeassistant__GetLiveContext',
    inputSchema,
    annotations: { readOnlyHint: true },
  };
  const listTools = vi.fn(async () => ({ tools: [tool] }));
  const callTool = vi.fn(async () => ({
    content: [{ type: 'text' as const, text: envelope(row) }],
  }));
  return { listTools, callTool, tool };
}

it('binds a natural question to one reviewed tool and rechecks authorization before dispatch', async () => {
  const client = fixture();
  const message = 'Is the desk light still lit?';
  const lights = [{ id, name: 'Desk light', aliases: ['Desk'] }];
  const subject = readSubject(message, lights);
  expect(subject?.id).toBe(id);
  expect(readSubject('Is the hall light still lit?', lights)).toBeUndefined();
  expect(
    readSubject('Is the desk light and hall lamp on?', lights),
  ).toBeUndefined();
  expect(
    readSubject(message, [...lights, { ...lights[0], id: 'light.other' }]),
  ).toBeUndefined();
  const select = vi.fn(async () => 'power' as const);
  const authorized = vi.fn(async () => true);
  const read = haosRead(
    id,
    'Desk',
    async (signal) =>
      (await chooseRead(select, message, authorized, signal)) !== null,
  );
  const signal = AbortSignal.timeout(5000);
  authorized.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await expect(read(client, id, signal)).rejects.toThrow();
  expect(client.callTool).not.toHaveBeenCalled();
  await expect(read(client, id, signal)).resolves.toEqual({
    entityId: id,
    state: 'on',
  });
  expect(client.callTool).toHaveBeenCalledTimes(1);
  client.tool.annotations.readOnlyHint = false;
  await expect(read(client, id, signal)).rejects.toThrow();
  expect(select).toHaveBeenCalledTimes(2);
  expect(client.callTool).toHaveBeenCalledTimes(1);
});

it('sends only the reviewed light filters and projects normalized state', async () => {
  const client = fixture();
  const signal = AbortSignal.timeout(5000);
  const read = haosRead(id, 'Desk');
  await expect(read(client, id, signal)).resolves.toEqual({
    entityId: id,
    state: 'on',
  });
  expect(client.callTool).toHaveBeenCalledWith(
    { name: client.tool.name, arguments: { name: id, domain: 'light' } },
    { signal, timeout: 5000 },
  );
  expect(client.callTool).toHaveBeenCalledTimes(1);
});

it('denies wrong targets, schema drift and missing read-only hints before invocation', async () => {
  const client = fixture();
  const signal = AbortSignal.timeout(5000);
  const read = haosRead(id, 'Desk');
  await expect(read(client, 'light.other', signal)).rejects.toThrow();
  expect(client.listTools).not.toHaveBeenCalled();
  client.tool.annotations.readOnlyHint = false;
  await expect(read(client, id, signal)).rejects.toThrow();
  client.tool.annotations.readOnlyHint = true;
  client.tool.inputSchema.properties.name.type = 'number';
  await expect(read(client, id, signal)).rejects.toThrow();
  expect(client.callTool).not.toHaveBeenCalled();
});

it.each([
  row + row,
  row.replace('Desk', 'Other'),
  row.replace('light', 'switch'),
  row.replace('on', 'unknown'),
  row + '  state: off\n',
  '[]',
  'not a list',
])('rejects ambiguous or invalid context %#', (yaml) => {
  expect(() => contextState(envelope(yaml), 'Desk')).toThrow();
});
