import { readFileSync, writeFileSync } from 'node:fs';
import {
  authenticate,
  keyName,
  registryName,
  provision,
} from '../apps/assistant-api/src/app/clients/registry.ts';

const action = process.argv[2] ?? 'ensure';
try {
  if (action === 'deliver') {
    const raw = readFileSync(
      '/var/lib/assistant/registry/' + registryName,
      'utf8',
    );
    const key = readFileSync(
      '/var/lib/assistant/credentials/' + keyName,
      'utf8',
    );
    if (!authenticate(raw, key)) throw Error();
    writeFileSync('/delivery/' + keyName, key, {
      mode: 0o600,
      flag: 'wx',
      flush: true,
    });
  } else {
    if (action !== 'ensure' && action !== 'rotate' && action !== 'revoke')
      throw Error();
    const result = provision(
      '/var/lib/assistant/registry',
      '/var/lib/assistant/credentials',
      action,
    );
    console.info(JSON.stringify({ event: 'client.provision', result }));
  }
} catch {
  console.error(
    'Provisioning failed. Check the command, volume state and recovery guide in docs/deployment/README.md.',
  );
  process.exitCode = 1;
}
