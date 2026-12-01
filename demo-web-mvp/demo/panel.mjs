import { readWallet } from './wallet.mjs';

// Read-only wallet view: address, network and ETH balance. Nothing is sent to the server or signed.
const button = document.getElementById('wallet');
const status = document.getElementById('wallet-status');
let connected = false;
let current = 0;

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
    const info = await readWallet(window.ethereum, authorize);
    if (current !== request) return;
    connected = Boolean(info);
    show(!info ? 'Nie udostępniono adresu.' : info.address + (info.isBase
      ? ' · Base · ' + (info.eth === null ? 'saldo niedostępne' : info.eth + ' ETH')
      : ' · Przełącz portfel na sieć Base, aby odczytać saldo.'));
    label();
  } catch (error) {
    if (current === request) show(error.code === 4001 ? 'Dostęp do adresu nie został udzielony.'
      : window.ethereum ? 'Odczyt portfela jest niedostępny.' : 'Nie wykryto portfela przeglądarkowego (np. MetaMask).');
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
for (const name of ['accountsChanged', 'chainChanged']) window.ethereum?.on?.(name, () => refresh(false));
