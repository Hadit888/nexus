import { randomBytes, randomUUID } from 'node:crypto';
import { config, fresh, guard } from '../risk-guardian/index.ts';
import { selectStrategies } from '../../bots/hybrid-liquidity/strategy-selector.ts';
import { allocate } from '../../bots/hybrid-liquidity/allocation-engine.ts';
import { executePaper } from '../execution/index.ts';
import { monitor } from '../../bots/hybrid-liquidity/monitor.ts';
import type { Portfolio } from '../../models/position.ts';
import type { Allocation } from '../../models/strategy.ts';
export function createPositionManager(market: any,clock=Date.now) {
  const sessions = new Map<string,{portfolio:Portfolio,expires:number,proposal?:{id:string,allocations:Allocation[],expires:number,status:string},busy?:boolean}>();
  function get(token: string) {
    const s=sessions.get(token);
    if(!s || s.expires<=clock()) {sessions.delete(token);throw new Error('Paper session missing or expired');}
    return s;
  }
  return {
    create(input: any) {
      for(const [key,s] of sessions) if(s.expires<=clock()) sessions.delete(key);
      if(sessions.size>=100) throw new Error('Paper session capacity reached');
      if(!input || !['treasury','user'].includes(input.scope) || !['approval','auto'].includes(input.mode)) throw new Error('Invalid portfolio scope or mode');
      if(!Number.isSafeInteger(input.budgetCents) || input.budgetCents<10000 || input.budgetCents>1000000000) throw new Error('Budget must be 100–10,000,000 paper USD');
      const settings=config(input);
      const portfolio:Portfolio={scope:input.scope,mode:input.mode,initialCents:input.budgetCents,cashCents:input.budgetCents,positions:[],...settings};
      const token=randomBytes(32).toString('hex');
      sessions.set(token,{portfolio,expires:clock()+86400000});
      return {token,portfolio:structuredClone(portfolio),storage:'In-memory; expires in 24h or on restart'};
    },
    async evaluate(token: string) {
      const s=get(token);
      if(s.busy) throw new Error('Portfolio evaluation in progress');
      s.busy=true;
      try {
        const snapshot=await market.snapshot();get(token);
        const decisions=selectStrategies(snapshot,s.portfolio);
        const allocations=fresh(snapshot,s.portfolio.limits,clock())?allocate(decisions,s.portfolio):[];
        const errors=guard(s.portfolio,allocations,decisions,snapshot,clock());
        s.proposal={id:randomUUID(),allocations,expires:clock()+120000,status:errors.length?'blocked':'pending'};
        if(s.portfolio.mode==='auto' && allocations.length && !errors.length) {
          executePaper(s.portfolio,allocations,decisions,snapshot,clock());s.proposal.status='executed';
        }
        return {snapshot,decisions,proposal:structuredClone(s.proposal),errors,portfolio:structuredClone(s.portfolio)};
      } finally {s.busy=false;}
    },
    async approve(token: string,id: string) {
      const s=get(token);
      if(s.busy) throw new Error('Portfolio evaluation in progress');
      s.busy=true;
      try {
        if(s.portfolio.mode!=='approval' || s.proposal?.id!==id || s.proposal.status!=='pending' || s.proposal.expires<=clock()) throw new Error('Proposal missing, expired or already consumed');
        const snapshot=await market.snapshot();get(token);
        if(s.proposal.expires<=clock()) throw new Error('Proposal expired');
        const positions=executePaper(s.portfolio,s.proposal.allocations,selectStrategies(snapshot,s.portfolio),snapshot,clock());
        s.proposal.status='executed';return {positions,portfolio:structuredClone(s.portfolio)};
      } finally {s.busy=false;}
    },
    async monitor(token: string) {
      const s=get(token),snapshot=await market.snapshot();get(token);
      return {portfolio:structuredClone(s.portfolio),monitor:monitor(s.portfolio,snapshot,clock()),snapshotAt:snapshot.fetchedAt};
    },
  };
}
