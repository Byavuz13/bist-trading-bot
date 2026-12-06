import { macd } from '../indicators/technical.ts';
import type { Strategy, StrategyContext, StrategySignal } from '../types.ts';

export interface MacdMomentumParams {
  fastPeriod?: number;
  slowPeriod?: number;
  signalPeriod?: number;
}

export class MacdMomentumStrategy implements Strategy {
  readonly name = 'macd-momentum';
  readonly description = 'MACD ve Sinyal çizgisi kesişimi + histogram momentum stratejisi';
  readonly fastPeriod: number;
  readonly slowPeriod: number;
  readonly signalPeriod: number;
  readonly minBars: number;

  constructor(params: MacdMomentumParams = {}) {
    this.fastPeriod = params.fastPeriod ?? 12;
    this.slowPeriod = params.slowPeriod ?? 26;
    this.signalPeriod = params.signalPeriod ?? 9;
    this.minBars = this.slowPeriod + this.signalPeriod + 2;
  }

  evaluate(ctx: StrategyContext): StrategySignal {
    const { candles, index } = ctx;
    if (index < this.minBars - 1) {
      return { action: 'HOLD', reason: 'Yeterli mum verisi bekleniyor', confidence: 0 };
    }

    const closes = candles.slice(0, index + 1).map((c) => c.close);
    const series = macd(closes, this.fastPeriod, this.slowPeriod, this.signalPeriod);
    const prev = series[index - 1];
    const curr = series[index];

    if (
      prev.macd === null ||
      prev.signal === null ||
      curr.macd === null ||
      curr.signal === null ||
      curr.histogram === null
    ) {
      return { action: 'HOLD', reason: 'MACD ısınma aşamasında', confidence: 0 };
    }

    const indicators = {
      macd: Number(curr.macd.toFixed(4)),
      signal: Number(curr.signal.toFixed(4)),
      histogram: Number(curr.histogram.toFixed(4)),
    };

    if (prev.macd <= prev.signal && curr.macd > curr.signal && curr.histogram > 0) {
      return {
        action: 'BUY',
        reason: `MACD sinyal çizgisini yukarı kesti (hist=${curr.histogram.toFixed(3)})`,
        confidence: 0.76,
        indicators,
      };
    }

    if (prev.macd >= prev.signal && curr.macd < curr.signal && curr.histogram < 0) {
      return {
        action: 'SELL',
        reason: `MACD sinyal çizgisini aşağı kesti (hist=${curr.histogram.toFixed(3)})`,
        confidence: 0.76,
        indicators,
      };
    }

    return {
      action: 'HOLD',
      reason: `MACD nötr (macd=${curr.macd.toFixed(3)}, signal=${curr.signal.toFixed(3)})`,
      confidence: 0.2,
      indicators,
    };
  }
}
