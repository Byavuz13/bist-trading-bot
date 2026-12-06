import type { Strategy } from '../types.ts';
import { EmaCrossoverStrategy } from './emaCrossover.ts';
import { RsiMeanReversionStrategy } from './rsiMeanReversion.ts';
import { MacdMomentumStrategy } from './macdMomentum.ts';

export type StrategyFactory = () => Strategy;

const STRATEGY_REGISTRY: Record<string, StrategyFactory> = {
  'ema-crossover': () => new EmaCrossoverStrategy(),
  'rsi-mean-reversion': () => new RsiMeanReversionStrategy(),
  'macd-momentum': () => new MacdMomentumStrategy(),
};

export function createStrategy(name: string): Strategy {
  const key = name.trim().toLowerCase();
  const factory = STRATEGY_REGISTRY[key];
  if (!factory) {
    const available = Object.keys(STRATEGY_REGISTRY).join(', ');
    throw new Error(`Unknown strategy "${name}". Available: ${available}`);
  }
  return factory();
}

export function listStrategies(): Array<{ name: string; description: string; minBars: number }> {
  return Object.values(STRATEGY_REGISTRY).map((factory) => {
    const s = factory();
    return { name: s.name, description: s.description, minBars: s.minBars };
  });
}
