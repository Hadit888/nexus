import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { listWallets, readWallet } from '../demo/wallet.mjs';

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

function harness(t, win) {
  const listeners = {};
  const button = { firstChild: { textContent: '' }, disabled: false, addEventListener: (_name, fn) => { listeners.click = fn; } };
  const status = { hidden: true, textContent: '' };
  const choices = { hidden: true, items: [], replaceChildren(...items) { this.items = items; } };
  globalThis.document = {
    getElementById: id => ({ wallet: button, 'wallet-status': status, 'wallet-choices': choices })[id],
    createElement: () => ({ addEventListener(_name, fn) { this.click = fn; } })
  };
  globalThis.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, ...win };
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  return { listeners, button, status, choices };
}
function announcing(...wallets) {
  const handlers = new Map();
  return {
    addEventListener: (name, fn) => handlers.set(name, fn),
    removeEventListener: name => handlers.delete(name),
    dispatchEvent: event => {
      if (event.type === 'eip6963:requestProvider') for (const detail of wallets) handlers.get('eip6963:announceProvider')({ detail });
    }
  };
}

test('Panel: jeden portfel łączy się od razu, drugie kliknięcie odłącza widok', async t => {
  const ethereum = { ...provider({ eth_requestAccounts: [address], eth_chainId: '0x2105', eth_getBalance: '0x2386f26fc10000' }), on() {} };
  const { listeners, button, status } = harness(t, { ethereum });
  await import('../demo/panel.mjs?case=single');
  await listeners.click();
  assert.equal(status.hidden, false);
  assert.equal(status.textContent, address + ' · Base · 0.010000 ETH');
  assert.equal(button.firstChild.textContent, 'Odłącz widok ');
  await listeners.click();
  assert.equal(status.hidden, true);
  assert.equal(button.firstChild.textContent, 'Połącz portfel ');
});

test('Panel: kilka portfeli daje listę do wyboru z MetaMaskiem na górze i nic nie łączy przed wyborem', async t => {
  const keplr = provider({ eth_requestAccounts: ['0x' + 'cd'.repeat(20)], eth_chainId: '0x1' });
  const metamask = provider({ eth_requestAccounts: [address], eth_chainId: '0x2105', eth_getBalance: '0x0' });
  const { listeners, status, choices } = harness(t, announcing(
    { info: { rdns: 'app.keplr', name: 'Keplr' }, provider: keplr },
    { info: { rdns: 'io.metamask', name: 'MetaMask' }, provider: metamask }
  ));
  await import('../demo/panel.mjs?case=choose');
  await listeners.click();
  assert.equal(status.textContent, 'Wybierz portfel:');
  assert.equal(choices.hidden, false);
  assert.deepEqual(choices.items.map(item => item.textContent), ['MetaMask', 'Keplr']);
  assert.deepEqual([...keplr.calls, ...metamask.calls], []);
  await choices.items[0].click();
  assert.equal(choices.hidden, true);
  assert.equal(status.textContent, address + ' · Base · 0.000000 ETH');
  assert.deepEqual(keplr.calls, []);
  assert.deepEqual(metamask.calls, ['eth_requestAccounts', 'eth_chainId', 'eth_getBalance']);
});

test('Panel: bez żadnego portfela pokazuje komunikat, a window.ethereum bez zgłoszenia nadal działa', async t => {
  const none = harness(t, {});
  await import('../demo/panel.mjs?case=none');
  await none.listeners.click();
  assert.equal(none.status.textContent, 'Nie wykryto portfela przeglądarkowego (np. MetaMask).');
  assert.equal(none.choices.hidden, true);
});

test('Lista portfeli: MetaMask pierwszy, TronLink pod window.ethereum nie udaje portfela przeglądarki', () => {
  const metamask = { info: { name: 'MetaMask', rdns: 'io.metamask' }, provider: { id: 'mm' } };
  const keplr = { info: { name: 'Keplr', rdns: 'app.keplr' }, provider: { id: 'kp' } };
  const tron = { isTronLink: true, isMetaMask: true, request() {} };
  assert.deepEqual(listWallets([keplr, metamask, keplr], tron).map(item => item.info.name), ['MetaMask', 'Keplr']);
  const plain = { request() {} };
  assert.deepEqual(listWallets([keplr], plain).map(item => item.info.name), ['Keplr', 'Portfel przeglądarki']);
  assert.deepEqual(listWallets([], undefined), []);
});
