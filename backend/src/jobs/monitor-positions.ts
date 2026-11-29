// On-demand monitoring only; no scheduler or automatic on-chain actions.
export const monitorPositions = (manager: any,token: string) => manager.monitor(token);
