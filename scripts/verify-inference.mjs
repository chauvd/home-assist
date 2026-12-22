import { workstationHeaders } from './workstation.mjs';
const port = Number(process.env.WEB_PORT ?? 4200);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error('Invalid WEB_PORT');
const response = await fetch(
  'http://127.0.0.1:' + port + '/api/inference/health',
  {
    headers: workstationHeaders(),
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  },
);
if (!response.ok)
  throw Error('Inference check returned HTTP ' + response.status);
const { status, readiness } = await response.json();
if (status !== 'ready') throw Error('Model unavailable');
console.log('Model available. Inference readiness:', readiness);
if (readiness === 'unknown' || !readiness) process.exitCode = 1;
