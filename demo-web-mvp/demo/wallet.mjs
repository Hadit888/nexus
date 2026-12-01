export const BASE_CHAIN_ID = '0x2105';
const isAddress = value => typeof value === 'string' && /^0x[a-f0-9]{40}$/i.test(value);

export async function readWallet(provider, authorize = false) {
  if (typeof provider?.request !== 'function') throw new Error('Brak portfela przeglądarkowego EIP-1193.');
  const accounts = await provider.request({method:authorize ? 'eth_requestAccounts' : 'eth_accounts'});
  const address = Array.isArray(accounts) && accounts.find(isAddress);
  if (!address) return null;
  const chain = await provider.request({method:'eth_chainId'});
  if (typeof chain !== 'string' || chain.toLowerCase() !== BASE_CHAIN_ID) return {address,isBase:false,eth:null};
  let eth = null;
  try {
    const wei = await provider.request({method:'eth_getBalance',params:[address,'latest']});
    if (typeof wei === 'string' && /^0x[a-f0-9]{1,64}$/i.test(wei)) {
      const value = BigInt(wei);
      const unit = 10n**18n;
      const fractional = String(value % unit).padStart(18,'0').slice(0,6);
      eth = value !== 0n && value < 10n**12n ? '<0.000001' : String(value/unit)+'.'+fractional;
    }
  } catch { /* Address and chain remain usable if the balance request fails. */ }
  return {address,isBase:true,eth};
}

// Lista portfeli do wyboru: MetaMask pierwszy; wstrzyknięty window.ethereum tylko gdy to nie TronLink (udaje portfel Ethereum, a jest siecią Tron).
export function listWallets(announced, ethereum) {
  const wallets = announced.filter((item, index) => announced.findIndex(other => other.provider === item.provider) === index);
  if (ethereum && !ethereum.isTronLink && !wallets.some(item => item.provider === ethereum)) {
    wallets.push({ info: { name: 'Portfel przeglądarki' }, provider: ethereum });
  }
  return wallets.sort((a, b) => Number(b.info?.rdns === 'io.metamask') - Number(a.info?.rdns === 'io.metamask'));
}
