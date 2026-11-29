import { jsonRequest } from '../../../../api/providers.mjs';
import { STANDARD_FACTORY } from '../aerodrome/index.ts';
import { SLIPSTREAM_FACTORIES } from '../slipstream/index.ts';
import type { Pool } from '../../models/pool.ts';
const word = (n: string | bigint) => BigInt(n).toString(16).padStart(64,'0');
export async function baseReader(fetcher = fetch, url = 'https://mainnet.base.org') {
  let nextId = 0;
  async function rpc(method: string, params: unknown[] = []) {
    if (!['eth_chainId','eth_blockNumber','eth_call'].includes(method)) throw new Error('Read-only RPC');
    const id = ++nextId;
    const result = await jsonRequest(fetcher,url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id,method,params})},64000);
    if (result.id !== id || result.error || typeof result.result !== 'string') throw new Error('Invalid RPC response');
    return result.result.toLowerCase();
  }
  if (await rpc('eth_chainId') !== '0x2105') throw new Error('Expected Base');
  const block = await rpc('eth_blockNumber');
  if (!/^0x[0-9a-f]+$/.test(block)) throw new Error('Invalid block');
  const call = async (to: string, data: string) => {
    const result = await rpc('eth_call',[{to,data},block]);
    if (!/^0x[0-9a-f]{64}$/.test(result)) throw new Error('Invalid ABI word');
    return result;
  };
  const readAddress = async (to: string, selector: string) => {
    const value = await call(to,selector);
    if (!/^0x0{24}[0-9a-f]{40}$/.test(value)) throw new Error('Invalid ABI address');
    return '0x'+value.slice(-40);
  };
  return {block, async validate(pool: Pool) {
    const [factory,token0,token1] = await Promise.all([
      readAddress(pool.id,'0xc45a0155'),readAddress(pool.id,'0x0dfe1681'),readAddress(pool.id,'0xd21220a7'),
    ]);
    if ([token0,token1].sort().join() !== [...pool.tokens].sort().join()) throw new Error('Token mismatch');
    let feePct: number, kind: Pool['kind'];
    if (pool.venue === 'standard') {
      if (factory !== STANDARD_FACTORY || BigInt(await call(factory,'0x5b16ebb7'+word(pool.id))) !== 1n) throw new Error('Unknown standard pool');
      const stable = BigInt(await call(pool.id,'0x22be3de1'));
      if (stable !== 0n && stable !== 1n) throw new Error('Invalid stable flag');
      kind = stable === 1n ? 'stable' : 'volatile';
      feePct = Number(BigInt(await call(factory,'0xcc56b2c5'+word(pool.id)+word(stable))))/100;
      if (feePct > 3) throw new Error('Invalid standard fee');
    } else {
      if (!SLIPSTREAM_FACTORIES.includes(factory)) throw new Error('Unsupported Slipstream factory');
      const spacing = BigInt(await call(pool.id,'0xd0c93a7c'));
      if (spacing <= 0n || spacing > 8388607n) throw new Error('Invalid tick spacing');
      // getPool(address,address,uint24) compatibility overload; key is spacing, not fee.
      const registered = await readAddress(factory,'0x1698ee82'+word(token0)+word(token1)+word(spacing));
      if (registered !== pool.id) throw new Error('Slipstream factory membership mismatch');
      kind = 'concentrated';
      feePct = Number(BigInt(await call(pool.id,'0xddca3f43')))/10000;
      if (feePct > 10) throw new Error('Invalid concentrated fee');
    }
    return {...pool,kind,feePct,verified:true,block};
  }};
}
