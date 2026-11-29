import { createMarketData } from '../engines/market-data/index.ts';
import { paperRotationDemo } from '../bots/hybrid-liquidity/rotation.ts';
import { createPositionManager } from './portfolio/index.ts';
import { liquiditySnapshot } from './liquidity/index.ts';
import { evaluateStrategies } from './strategies/index.ts';
import { defaultLimits, defaultAssumptions } from '../engines/risk-guardian/index.ts';
export function createHlb(options: any = {}) {
  const market=options.market??createMarketData(options),manager=createPositionManager(market,options.clock);
  return async ({method,path,headers,body,searchParams}: any) => {
    if(method==='GET' && path==='/api/hlb/config') return {limits:defaultLimits,assumptions:defaultAssumptions};
    if(method==='GET' && path==='/api/hlb/scan') return liquiditySnapshot(market);
    if (method === 'GET' && path === '/api/hlb/rotation') {
      const scenario = searchParams?.get('scenario') ?? 'opportunity';
      if (scenario !== 'costly' && scenario !== 'opportunity') throw new Error('Unknown paper scenario');
      return paperRotationDemo(scenario);
    }
    const token=headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if(method==='POST' && path==='/api/hlb/portfolio') return manager.create(JSON.parse(body));
    if(!token) throw new Error('Missing paper session');
    if(method==='POST' && path==='/api/hlb/evaluate') return evaluateStrategies(manager,token);
    if(method==='POST' && path==='/api/hlb/approve') return manager.approve(token,JSON.parse(body).proposalId);
    if(method==='GET' && path==='/api/hlb/portfolio') return manager.monitor(token);
    throw new Error('Unknown HLB route');
  };
}
