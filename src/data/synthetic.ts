import type { Candle } from '../types.ts';

export interface SyntheticOptions {
  bars?: number;
  startPrice?: number;
  seed?: number;
  startDate?: string;
}

/**
 * Generates deterministic BIST-like daily OHLCV candles with trend + cyclical waves
 * so strategies, backtester, and paper trading can be tested offline reliably.
 */
export function generateSyntheticCandles(options: SyntheticOptions = {}): Candle[] {
  const bars = options.bars ?? 260;
  const startPrice = options.startPrice ?? 100;
  let state = (options.seed ?? 42) >>> 0;
  const start = new Date(options.startDate ?? '2025-01-02T07:00:00.000Z');

  const nextRand = (): number => {
    // Linear congruential generator for deterministic output
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };

  const candles: Candle[] = [];
  let price = startPrice;
  const currentDate = new Date(start);

  while (candles.length < bars) {
    // Skip weekends to mimic BIST trading days
    const day = currentDate.getUTCDay();
    if (day === 0 || day === 6) {
      currentDate.setUTCDate(currentDate.getUTCDate() + 1);
      continue;
    }

    const i = candles.length;
    const cycle = Math.sin(i / 14) * 0.014 + Math.cos(i / 31) * 0.009;
    const drift = 0.0012;
    const noise = (nextRand() - 0.5) * 0.028;
    const ret = drift + cycle + noise;

    const open = price;
    const close = Math.max(1, Number((open * (1 + ret)).toFixed(2)));
    const spread = Math.max(0.004, Math.abs(ret) * 0.65 + nextRand() * 0.012);
    const high = Number((Math.max(open, close) * (1 + spread)).toFixed(2));
    const low = Number(Math.max(0.5, Math.min(open, close) * (1 - spread)).toFixed(2));
    const volume = Math.round(1_500_000 + nextRand() * 4_500_000);

    candles.push({
      timestamp: currentDate.toISOString(),
      open,
      high,
      low,
      close,
      volume,
    });

    price = close;
    currentDate.setUTCDate(currentDate.getUTCDate() + 1);
  }

  return candles;
}
