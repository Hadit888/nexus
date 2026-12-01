import { readWallet } from './wallet.mjs';

// Read-only wallet view: address, network and ETH balance. Nothing is sent to the server or signed.
const button = document.getElementById('wallet');
const status = document.getElementById('wallet-status');
const choices = document.getElementById('wallet-choices');
const watched = new WeakSet();
let connected = false;
let current = 0;
let active;
let found;

function show(text) {
  status.hidden = !text;
  status.textContent = text;
}
function label() {
  button.firstChild.textContent = connected ? 'Odłącz widok ' : 'Połącz portfel ';
}
function clearChoices() {
  choices.hidden = true;
  choices.replaceChildren();
}

// EIP-6963: every installed wallet announces itself, so the person can pick one (MetaMask is listed first).
function discover() {
  found ??= new Promise(resolve => {
    const announced = [];
    const onAnnounce = event => {
      if (typeof event.detail?.provider?.request === 'function') announced.push(event.detail);
    };
    window.addEventListener('eip6963:announceProvider', onAnnounce);
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    setTimeout(() => {
      window.removeEventListener('eip6963:announceProvider', onAnnounce);
      const wallets = announced.filter((item, index) => announced.findIndex(other => other.provider === item.provider) === index);
      if (window.ethereum && !wallets.some(item => item.provider === window.ethereum)) {
        wallets.push({ info: { name: 'Portfel przeglądarki' }, provider: window.ethereum });
      }
      wallets.sort((a, b) => Number(b.info?.rdns === 'io.metamask') - Number(a.info?.rdns === 'io.metamask'));
      resolve(wallets);
    }, 300);
  });
  return found;
}

async function refresh(authorize) {
  if (!authorize && !connected) return;
  const request = ++current;
  show('Odczyt portfela…');
  button.disabled = true;
  try {
    const info = await readWallet(active, authorize);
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

function connect(provider) {
  active = provider;
  if (provider && !watched.has(provider)) {
    watched.add(provider);
    for (const name of ['accountsChanged', 'chainChanged']) provider.on?.(name, () => { if (active === provider) refresh(false); });
  }
  return refresh(true);
}

function offer(wallets) {
  show('Wybierz portfel:');
  choices.hidden = false;
  choices.replaceChildren(...wallets.map(wallet => {
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.className = 'primary';
    choice.textContent = wallet.info?.name ?? 'Portfel';
    choice.addEventListener('click', () => {
      clearChoices();
      return connect(wallet.provider);
    });
    return choice;
  }));
}

button.addEventListener('click', async () => {
  if (connected) {
    connected = false;
    current++;
    active = undefined;
    clearChoices();
    show('');
    label();
    return;
  }
  const wallets = await discover();
  if (wallets.length > 1) return offer(wallets);
  clearChoices();
  return connect(wallets[0]?.provider);
});
discover();
