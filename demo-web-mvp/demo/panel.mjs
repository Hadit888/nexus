import { readWallet } from './wallet.mjs';

// Read-only wallet view: address, network and ETH balance. Nothing is sent to the server or signed.
const button = document.getElementById('wallet');
const status = document.getElementById('wallet-status');
let connected = false;
let current = 0;
let found;

// EIP-6963: wallets announce themselves, so MetaMask is found even when another wallet owns window.ethereum.
function discover() {
  found ??= new Promise(resolve => {
    const announced = [];
    const onAnnounce = event => { if (event.detail?.provider) announced.push(event.detail); };
    window.addEventListener('eip6963:announceProvider', onAnnounce);
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    setTimeout(() => {
      window.removeEventListener('eip6963:announceProvider', onAnnounce);
      const pick = announced.find(item => item.info?.rdns === 'io.metamask') ?? announced[0];
      const provider = pick?.provider ?? window.ethereum;
      for (const name of ['accountsChanged', 'chainChanged']) provider?.on?.(name, () => refresh(false));
      resolve(provider);
    }, 300);
  });
  return found;
}

function show(text) {
  status.hidden = !text;
  status.textContent = text;
}
function label() {
  button.firstChild.textContent = connected ? 'Odłącz widok ' : 'Połącz portfel ';
}
async function refresh(authorize) {
  if (!authorize && !connected) return;
  const request = ++current;
  show('Odczyt portfela…');
  button.disabled = true;
  try {
    const provider = await discover();
    const info = await readWallet(provider, authorize);
    if (current !== request) return;
    connected = Boolean(info);
    show(!info ? 'Nie udostępniono adresu.' : info.address + (info.isBase
      ? ' · Base · ' + (info.eth === null ? 'saldo niedostępne' : info.eth + ' ETH')
      : ' · Przełącz portfel na sieć Base, aby odczytać saldo.'));
    label();
  } catch (error) {
    if (current === request) show(error.code === 4001 ? 'Dostęp do adresu nie został udzielony.'
      : /Brak portfela/.test(error.message) ? 'Nie wykryto portfela przeglądarkowego (np. MetaMask).' : 'Odczyt portfela jest niedostępny.');
  } finally {
    if (current === request) button.disabled = false;
  }
}

button.addEventListener('click', () => {
  if (!connected) return refresh(true);
  connected = false;
  current++;
  show('');
  label();
});
discover();
