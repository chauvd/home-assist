import { readFileSync } from 'node:fs';
import { join } from 'node:path';
export function workstationHeaders() {
  const file =
    process.env.ASSISTANT_SATELLITE_KEY_FILE ||
    (process.env.LOCALAPPDATA &&
      join(process.env.LOCALAPPDATA, 'HomeAssist', 'workstation.key'));
  if (!file)
    throw Error(
      'Set ASSISTANT_SATELLITE_KEY_FILE to a protected workstation key file.',
    );
  let key;
  try {
    key = readFileSync(file, 'utf8');
  } catch {
    throw Error(
      'Provision the workstation credential before running this check.',
    );
  }
  if (!/^sat_[a-f0-9]{64}$/.test(key))
    throw Error('Invalid workstation credential file.');
  return { Authorization: 'Bearer ' + key };
}
