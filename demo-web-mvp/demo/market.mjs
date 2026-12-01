export const POOL = '0x4e962bb3889bf030368f56810a9c96b83cb3e778';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const BTC = '0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf';
const endpoint = 'https://mainnet.base.org';
const selectors = ['0x0dfe1681','0xd21220a7','0x3850c7bd','0xf3058399','0x46141319','0x1a686502'];

// Fixed destination and read methods only. All contract values refer to one safe block.
export async function readMarket(send = fetch, now = Date.now()) {
  const signal = AbortSignal.timeout(15000);
  async function rpc(method, params) {
    const response = await send(endpoint, {method:'POST', signal, headers:{'content-type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0', id:1, method, params})});
    if (!response.ok) throw Error('Base RPC unavailable');
    const data = await response.json();
    if (data.error || data.result == null) throw Error('Missing Base RPC result');
    return data.result;
  }
  const [chain, block] = await Promise.all([rpc('eth_chainId',[]),rpc('eth_getBlockByNumber',['safe',false])]);
  const timestamp = Number(BigInt(block.timestamp)) * 1000;
  if (chain !== '0x2105' || !/^0x[0-9a-f]{64}$/i.test(block.hash) || !Number.isSafeInteger(timestamp) ||
      now - timestamp > 600000 || timestamp > now + 15000) throw Error('Invalid or stale Base block');
  const words = await Promise.all(selectors.map(data => rpc('eth_call', [{to:POOL,data},{blockHash:block.hash,requireCanonical:true}])));
  if (!words.every(x => /^0x(?:[0-9a-f]{64})+$/i.test(x))) throw Error('Invalid ABI response');
  const tokens = words.slice(0,2).map(x => '0x' + x.slice(-40).toLowerCase());
  if (tokens[0] !== USDC || tokens[1] !== BTC || BigInt(words[5]) === 0n) throw Error('Unexpected or empty pool');
  const sqrt = Number(BigInt(words[2].slice(0,66))) / 2**96;
  const price = 100 / (sqrt*sqrt); // USDC per cbBTC: token1 has 8 decimals, token0 has 6.
  if (!Number.isFinite(price) || price <= 0) throw Error('Invalid pool price');
  return {block:Number(BigInt(block.number)),hash:block.hash, timestamp, price,
    growth:words.slice(3,5).map(x=>BigInt(x).toString())};
}
