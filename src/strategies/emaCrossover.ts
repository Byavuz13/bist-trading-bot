import { ema, rsi } from '../indicators/technical.ts';
import type { Strategy, StrategyContext, StrategySignal } from '../types.ts';

export interface EmaCrossoverParams {
  fastPeriod?: number;
  slowPeriod?: number;
  rsiPeriod?: number;
  rsiBuyMax?: number;
}

export class EmaCrossoverStrategy implements Strategy {
  readonly name = 'ema-crossover';
  readonly description =
    'EMA hızlı/yavaş kesişimi + RSI aşırı alım filtresi (trend takip stratejisi)';
  readonly fastPeriod: number;
  readonly slowPeriod: number;
  readonly rsiPeriod: number;
  readonly rsiBuyMax: number;
  readonly minBars: number;

  constructor(params: EmaCrossoverParams = {}) {
    this.fastPeriod = params.fastPeriod ?? 9;
    this.slowPeriod = params.slowPeriod ?? 21;
    this.rsiPeriod = params.rsiPeriod ?? 14;
    this.rsiBuyMax = params.rsiBuyMax ?? 72;
    if (this.fastPeriod >= this.slowPeriod) {
      throw new Error('fastPeriod must be smaller than slowPeriod');
    }
    this.minBars = Math.max(this.slowPeriod + 2, this.rsiPeriod + 2);
  }

  evaluate(ctx: StrategyContext): StrategySignal {
    const { candles, index } = ctx;
    if (index < this.minBars - 1) {
      return { action: 'HOLD', reason: 'Yeterli mum verisi bekleniyor', confidence: 0 };
    }

    const closes = candles.slice(0, index + 1).map((c) => c.close);
    const fastSeries = ema(closes, this.fastPeriod);
    const slowSeries = ema(closes, this.slowPeriod);
    const rsiSeries = rsi(closes, this.rsiPeriod);

    const prevFast = fastSeries[index - 1];
    const prevSlow = slowSeries[index - 1];
    const currFast = fastSeries[index];
    const currSlow = slowSeries[index];
    const currRsi = rsiSeries[index];

    if (
      prevFast === null ||
      prevSlow === null ||
      currFast === null ||
      currSlow === null ||
      currRsi === null
    ) {
      return { action: 'HOLD', reason: 'İndikatör ısınma aşamasında', confidence: 0 };
    }

    const indicators = {
      emaFast: Number(currFast.toFixed(4)),
      emaSlow: Number(currSlow.toFixed(4)),
      rsi: Number(currRsi.toFixed(2)),
    };

    const bullishCross = prevFast <= prevSlow && currFast > currSlow;
    const bearishCross = prevFast >= prevSlow && currFast < currSlow;

    if (bullishCross && currRsi <= this.rsiBuyMax) {
      const spreadPct = Math.min(1, ((currFast - currSlow) / currSlow) * 100);
      return {
        action: 'BUY',
        reason: `EMA(${this.fastPeriod}) yukarı kesti EMA(${this.slowPeriod}), RSI=${currRsi.toFixed(1)}`,
        confidence: Number(Math.max(0.55, Math.min(0.95, 0.65 + spreadPct * 0.1)).toFixed(2)),
        indicators,
      };
    }

    if (bearishCross) {
      return {
        action: 'SELL',
        reason: `EMA(${this.fastPeriod}) aşağı kesti EMA(${this.slowPeriod}), RSI=${currRsi.toFixed(1)}`,
        confidence: 0.75,
        indicators,
      };
    }

    return {
      action: 'HOLD',
      reason: `Kesişim yok (EMA${this.fastPeriod}=${currFast.toFixed(2)}, EMA${this.slowPeriod}=${currSlow.toFixed(2)})`,
      confidence: 0.2,
      indicators,
    };
  }
}
