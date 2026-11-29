import { randomBytes, scryptSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const salt = randomBytes(16).toString('hex');
const password = randomBytes(21).toString('base64url');
const hash = scryptSync(password, Buffer.from(salt, 'hex'), 64).toString('hex');
const email = 'demo@alvarofi.test';
const environment = [
  'DEMO_EMAIL=' + email,
  'DEMO_PASSWORD_HASH=' + salt + ':' + hash,
  'SESSION_SECRET=' + randomBytes(32).toString('hex'),
].join('\n') + '\n';
try {
  writeFileSync('.env', environment, { mode: 0o600, flag: 'wx' });
  process.stdout.write('Konto: ' + email + '\nHasło testowe (pokazane raz): ' + password + '\n');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  process.stderr.write('Plik .env już istnieje. Zachowano aktualne dane logowania.\n');
}
