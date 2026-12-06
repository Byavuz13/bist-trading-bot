import type { Candle, MarketAnomaly, RotationSignal } from '../types.ts';

export interface WatchlistAsset {
  symbol: string;
  sector: string;
}

export const GLOBAL_EVENT_WATCHLIST: WatchlistAsset[] = [
  { symbol: 'BTC-USD', sector: 'Kripto' },
  { symbol: 'ETH-USD', sector: 'Kripto' },
  { symbol: 'NET', sector: 'Siber Güvenlik' },
  { symbol: 'CRWD', sector: 'Siber Güvenlik' },
  { symbol: 'PANW', sector: 'Siber Güvenlik' },
  { symbol: 'IONQ', sector: 'Kuantum' },
  { symbol: 'RGTI', sector: 'Kuantum' },
];

export const BIST_EVENT_WATCHLIST: WatchlistAsset[] = [
  { symbol: 'ASELS.IS', sector: 'BIST Savunma' },
  { symbol: 'THYAO.IS', sector: 'BIST Ulaştırma' },
  { symbol: 'GARAN.IS', sector: 'BIST Bankacılık' },
  { symbol: 'MIATK.IS', sector: 'BIST Teknoloji' },
  { symbol: 'XU100.IS', sector: 'BIST Endeks' },
];

export function detectAssetAnomaly(
  symbol: string,
  sector: string,
  candles: readonly Candle[],
  lookback = 20,
): MarketAnomaly | null {
  if (candles.length < 5) return null;

  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  if (prev.close <= 0) return null;

  const dailyReturnPct = ((last.close - prev.close) / prev.close) * 100;

  const startIdx = Math.max(1, candles.length - 1 - lookback);
  const histReturns: number[] = [];
  const histVolumes: number[] = [];

  for (let i = startIdx; i < candles.length - 1; i++) {
    const cPrev = candles[i - 1].close;
    const cCurr = candles[i].close;
    if (cPrev > 0) {
      histReturns.push(((cCurr - cPrev) / cPrev) * 100);
    }
    if (candles[i].volume > 0) {
      histVolumes.push(candles[i].volume);
    }
  }

  let returnZScore = 0;
  if (histReturns.length >= 2) {
    const mean = histReturns.reduce((a, b) => a + b, 0) / histReturns.length;
    const variance =
      histReturns.reduce((a, b) => a + (b - mean) ** 2, 0) / (histReturns.length - 1);
    const std = Math.sqrt(variance);
    if (std > 0) {
      returnZScore = (dailyReturnPct - mean) / std;
    }
  }

  const avgVol =
    histVolumes.length > 0
      ? histVolumes.reduce((a, b) => a + b, 0) / histVolumes.length
      : 0;
  const volumeRatio = avgVol > 0 ? last.volume / avgVol : 1;

  const absZ = Math.abs(returnZScore);
  const absRet = Math.abs(dailyReturnPct);

  let severity: MarketAnomaly['severity'] = 'NORMAL';
  if (absZ >= 2.5 || absRet >= 8 || volumeRatio >= 2.5) {
    severity = 'EXTREME';
  } else if (absZ >= 1.6 || absRet >= 4 || volumeRatio >= 1.6) {
    severity = 'ELEVATED';
  }

  const direction: MarketAnomaly['direction'] =
    dailyReturnPct >= 1 ? 'SPIKE_UP' : dailyReturnPct <= -1 ? 'DROP' : 'FLAT';

  return {
    symbol,
    sector,
    latestClose: Number(last.close.toFixed(2)),
    dailyReturnPct: Number(dailyReturnPct.toFixed(2)),
    returnZScore: Number(returnZScore.toFixed(2)),
    volumeRatio: Number(volumeRatio.toFixed(2)),
    severity,
    direction,
    timestamp: last.timestamp,
  };
}

/**
 * Detects sharp cross-sector rotation (e.g., Crypto dropping while Cybersecurity/Quantum surges).
 */
export function detectSectorRotations(anomalies: readonly MarketAnomaly[]): RotationSignal[] {
  const sectorMap = new Map<string, number[]>();
  for (const a of anomalies) {
    const arr = sectorMap.get(a.sector) ?? [];
    arr.push(a.dailyReturnPct);
    sectorMap.set(a.sector, arr);
  }

  const sectorAverages: Array<{ sector: string; avgReturn: number }> = [];
  for (const [sector, returns] of sectorMap.entries()) {
    const avgReturn = returns.reduce((x, y) => x + y, 0) / returns.length;
    sectorAverages.push({ sector, avgReturn });
  }

  const rotations: RotationSignal[] = [];
  for (const loser of sectorAverages) {
    if (loser.avgReturn > -2.5) continue;
    for (const winner of sectorAverages) {
      if (winner.avgReturn < 2.5) continue;
      const spreadPct = Number((winner.avgReturn - loser.avgReturn).toFixed(2));
      if (spreadPct >= 6) {
        rotations.push({
          title: `Sermaye Rotasyonu: ${loser.sector} -> ${winner.sector}`,
          fromSector: loser.sector,
          toSector: winner.sector,
          spreadPct,
          description: `${loser.sector} ortalama %${loser.avgReturn.toFixed(2)} düşerken ${winner.sector} ortalama %+${winner.avgReturn.toFixed(2)} yükseldi (fark: %${spreadPct}).`,
        });
      }
    }
  }

  return rotations.sort((a, b) => b.spreadPct - a.spreadPct);
}
