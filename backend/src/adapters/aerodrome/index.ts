export const STANDARD_FACTORY = '0x420dd381b31aef6683db6b902084cb0ffece40da';
export const TOKENS = Object.freeze({
  '0x4200000000000000000000000000000000000006': 'WETH',
  '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913': 'USDC',
  '0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf': 'cbBTC',
  '0xd9aaec86b65d86f6a7b5b1b0c42ffa531710b6ca': 'USDbC',
});
export function supportedPair(tokens: string[]) {
  const names = tokens.map(t => TOKENS[t]).sort().join('/');
  return ['USDC/WETH','WETH/cbBTC','USDC/USDbC'].includes(names);
}
export const standard = {dex:'aerodrome-base',venue:'standard' as const};
