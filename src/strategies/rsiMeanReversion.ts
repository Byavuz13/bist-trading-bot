import { rsi, sma } from '../indicators/technical.ts';
import type { Strategy, StrategyContext, StrategySignal } from '../types.ts';

export interface RsiMeanReversionParams {
  rsiPeriod?: number;
  oversold?: number;
  overbought?: number;
  trendSmaPeriod?: number;
}

export class RsiMeanReversionStrategy implements Strategy {
  readonly name = 'rsi-mean-reversion';
  readonly description =
    'RSI aşırı satım/aşırı alım ortalamaya dönüş stratejisi (SMA trend filtresi ile)';
  readonly rsiPeriod: number;
  readonly oversold: number;
  readonly overbought: number;
  readonly trendSmaPeriod: number;
  readonly minBars: number;

  constructor(params: RsiMeanReversionParams = {}) {
    this.rsiPeriod = params.rsiPeriod ?? 14;
    this.oversold = params.oversold ?? 32;
    this.overbought = params.overbought ?? 68;
    this.trendSmaPeriod = params.trendSmaPeriod ?? 50;
    this.minBars = Math.max(this.rsiPeriod + 2, this.trendSmaPeriod);
  }

  evaluate(ctx: StrategyContext): StrategySignal {
    const { candles, index } = ctx;
    if (index < this.minBars - 1) {
      return { action: 'HOLD', reason: 'Yeterli mum verisi bekleniyor', confidence: 0 };
    }

    const closes = candles.slice(0, index + 1).map((c) => c.close);
    const rsiSeries = rsi(closes, this.rsiPeriod);
    const smaSeries = sma(closes, this.trendSmaPeriod);

    const prevRsi = rsiSeries[index - 1];
    const currRsi = rsiSeries[index];
    const currSma = smaSeries[index];
    const currPrice = closes[index];

    if (prevRsi === null || currRsi === null || currSma === null) {
      return { action: 'HOLD', reason: 'İndikatör ısınma aşamasında', confidence: 0 };
    }

    const indicators = {
      rsi: Number(currRsi.toFixed(2)),
      trendSma: Number(currSma.toFixed(4)),
      close: currPrice,
    };

    // Buy on recovery from oversold when price is near or above long-term trend filter (within 6%)
    if (prevRsi <= this.oversold && currRsi > this.oversold && currPrice >= currSma * 0.94) {
      return {
        action: 'BUY',
        reason: `RSI aşırı satımdan döndü (${prevRsi.toFixed(1)} -> ${currRsi.toFixed(1)})`,
        confidence: 0.72,
        indicators,
      };
    }

    if (currRsi >= this.overbought) {
      return {
        action: 'SELL',
        reason: `RSI aşırı alım bölgesinde (${currRsi.toFixed(1)} >= ${this.overbought})`,
        confidence: 0.74,
        indicators,
      };
    }

    return {
      action: 'HOLD',
      reason: `RSI nötr bölgede (${currRsi.toFixed(1)})`,
      confidence: 0.2,
      indicators,
    };
  }
}
