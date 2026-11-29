// On-demand job. Calling evaluate in auto mode commits paper allocations once.
export const evaluateStrategies = (manager: any,token: string) => manager.evaluate(token);
