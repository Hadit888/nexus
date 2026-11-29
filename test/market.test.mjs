import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readSnapshot, signals } from '../src/market.mjs';
import { liquidityScenario } from '../src/scenario.mjs';

const raw = { chain:'Base',project:'aerodrome-slipstream',pool:'provider-1',symbol:'WETH-USDC',tvlUsd:100000,apy:12,apyBase:3,apyReward:9 };
const readOne = overrides => readSnapshot({data:[{...raw,...overrides} ]})[0];

test('imports only supported Aerodrome pools on Base and excludes demo entries', () => {
  const pool = readSnapshot({data:[raw,{...raw,chain:'Ethereum'},{...raw,project:'other'},{...raw,project:'demo-aerodrome'}]});
  assert.equal(pool.length,1);
  assert.equal(pool[0].classification,'concentrated');
});

test('keeps provider fields separate and distinguishes missing data from zero', () => {
  assert.deepEqual(
    readOne({apy:null,apyBase:0,apyReward:9,tvlUsd:'1000'}),
    {id:'provider-1',symbol:'WETH-USDC',strategy:'Aerodrome Slipstream',tvl:null,total:null,base:0,rewards:9,classification:'concentrated'},
  );
});

test('rejects malformed, empty and ambiguous imports', () => {
  assert.throws(() => readSnapshot({}));
  assert.throws(() => readSnapshot({data:[]}));
  assert.throws(() => readSnapshot({data:[raw,raw]}));
  assert.throws(() => readOne({pool:''}));
});

test('flags liquidity, exposure to incentives and concentration without calculating an overall rating', () => {
  const pool = readOne();
  assert.deepEqual(signals(pool),[
    'TVL poniżej 250 tys. USD',
    'Nagrody to co najmniej 50% raportowanych składowych',
    'Wynik zależy od zakresu ceny',
  ]);
  assert.ok(signals(readOne({apyReward:null})).includes('Niepełne dane'));
});

test('reward scenario handles boundary values, unknown data and invalid changes', () => {
  const pool = readOne();
  assert.equal(liquidityScenario(pool,-50),4.5);
  assert.equal(liquidityScenario(pool,-100),0);
  assert.equal(liquidityScenario(pool,100),18);
  assert.equal(liquidityScenario(pool,101),null);
  assert.equal(liquidityScenario(readOne({apyReward:null}),-50),null);
});
