import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readWallet } from '../demo/wallet.mjs';

const address = '0x' + 'ab'.repeat(20);
function provider(answers) {
  const calls = [];
  return { calls, async request({ method }) { calls.push(method); return answers[method]; } };
}

test('Portfel: odczyt adresu, sieci Base i salda ETH, bez żadnych innych metod', async () => {
  const wallet = provider({ eth_requestAccounts: [address], eth_chainId: '0x2105', eth_getBalance: '0xde0b6b3a7640000' });
  assert.deepEqual(await readWallet(wallet, true), { address, isBase: true, eth: '1.000000' });
  assert.deepEqual(wallet.calls, ['eth_requestAccounts', 'eth_chainId', 'eth_getBalance']);
});

test('Portfel: inna sieć nie pyta o saldo, brak konta daje null, brak portfela zgłasza błąd', async () => {
  const other = provider({ eth_accounts: [address], eth_chainId: '0x1' });
  assert.deepEqual(await readWallet(other), { address, isBase: false, eth: null });
  assert.deepEqual(other.calls, ['eth_accounts', 'eth_chainId']);
  assert.equal(await readWallet(provider({ eth_accounts: [] })), null);
  await assert.rejects(readWallet(undefined), /Brak portfela/);
});

test('Panel: kod strony korzysta tylko z metod odczytu i nie ma ścieżki podpisu ani wysyłki', () => {
  const code = readFileSync(new URL('../demo/wallet.mjs', import.meta.url), 'utf8') +
    readFileSync(new URL('../demo/panel.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(code, /eth_sendTransaction|personal_sign|eth_sign|signTypedData|wallet_|fetch\(|XMLHttpRequest|innerHTML|localStorage/);
});

test('Panel: kliknięcie łączy widok, pokazuje adres i saldo, drugie kliknięcie odłącza', async t => {
  const listeners = {};
  const button = { firstChild: { textContent: '' }, disabled: false, addEventListener: (_n, fn) => { listeners.click = fn; } };
  const status = { hidden: true, textContent: '' };
  const ethereum = { ...provider({ eth_requestAccounts: [address], eth_chainId: '0x2105', eth_getBalance: '0x2386f26fc10000' }), on() {} };
  globalThis.document = { getElementById: id => ({ wallet: button, 'wallet-status': status })[id] };
  globalThis.window = { ethereum, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  await import('../demo/panel.mjs');
  await listeners.click();
  assert.equal(status.hidden, false);
  assert.equal(status.textContent, address + ' · Base · 0.010000 ETH');
  assert.equal(button.firstChild.textContent, 'Odłącz widok ');
  await listeners.click();
  assert.equal(status.hidden, true);
  assert.equal(button.firstChild.textContent, 'Połącz portfel ');
});

test('Panel: wybiera MetaMask przez EIP-6963, gdy inny portfel zajmuje window.ethereum', async t => {
  const listeners = {};
  const button = { firstChild: { textContent: '' }, disabled: false, addEventListener: (_n, fn) => { listeners.click = fn; } };
  const status = { hidden: true, textContent: '' };
  const decoy = provider({ eth_requestAccounts: ['0x' + 'cd'.repeat(20)], eth_chainId: '0x1' });
  const metamask = provider({ eth_requestAccounts: [address], eth_chainId: '0x2105', eth_getBalance: '0x0' });
  const announce = new Map();
  globalThis.document = { getElementById: id => ({ wallet: button, 'wallet-status': status })[id] };
  globalThis.window = {
    ethereum: decoy,
    addEventListener: (name, fn) => announce.set(name, fn),
    removeEventListener: name => announce.delete(name),
    dispatchEvent: event => {
      if (event.type !== 'eip6963:requestProvider') return;
      announce.get('eip6963:announceProvider')({ detail: { info: { rdns: 'com.brave.wallet' }, provider: decoy } });
      announce.get('eip6963:announceProvider')({ detail: { info: { rdns: 'io.metamask' }, provider: metamask } });
    }
  };
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  await import('../demo/panel.mjs?case=eip6963');
  await listeners.click();
  assert.equal(status.textContent, address + ' · Base · 0.000000 ETH');
  assert.deepEqual(decoy.calls, []);
  assert.deepEqual(metamask.calls, ['eth_requestAccounts', 'eth_chainId', 'eth_getBalance']);
});
