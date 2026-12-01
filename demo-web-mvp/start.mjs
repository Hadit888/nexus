import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
if (!existsSync('.env') && !process.env.DEMO_PASSWORD_HASH && process.env.NODE_ENV !== 'production') {
  const result = spawnSync(process.execPath, ['demo/setup.mjs'], {stdio: 'inherit'});
  if (result.status !== 0) process.exit(1);
}
if (existsSync('.env')) process.loadEnvFile('.env');
const {handleRequest, sampleMarket} = await import('./demo/server.mjs');
const {createServer} = await import('node:http');
const server = createServer(handleRequest);
server.listen(Number(process.env.PORT || 4174), process.env.HOST || '0.0.0.0', () => {
  const sample = () => sampleMarket().catch(() => console.warn('Odczyt rynku niedostępny.'));
  sample();
  setInterval(sample, 300000).unref();
  console.log('Nexus · port ' + server.address().port);
});
