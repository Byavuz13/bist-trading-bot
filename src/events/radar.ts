import { generateSyntheticCandles } from '../data/synthetic.ts';
import { fetchYahooCandles } from '../data/yahoo.ts';
import type { Candle, MarketAnomaly, MarketEventItem, RadarReport } from '../types.ts';
import { analyzeMarketEvents } from './analyzer.ts';
import {
  BIST_EVENT_WATCHLIST,
  detectAssetAnomaly,
  detectSectorRotations,
  GLOBAL_EVENT_WATCHLIST,
  type WatchlistAsset,
} from './anomaly.ts';
import {
  fetchArxivPapers,
  fetchCisaAdvisories,
  fetchCustomRssFeed,
  getOfflineDemoEvents,
} from './feeds.ts';

export interface RadarOptions {
  offline?: boolean;
  watchlist?: 'bist' | 'global' | 'all';
  rssUrls?: string[];
}

function buildOfflineWatchlistCandles(asset: WatchlistAsset, idx: number): Candle[] {
  const candles = generateSyntheticCandles({
    bars: 40,
    startPrice: 100 + idx * 18,
    seed: 100 + idx * 13,
  });

  // Inject realistic post-quantum / rotation shock on the final bar for offline demo
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];

  if (asset.sector === 'Kripto') {
    const shockClose = Number((prev.close * 0.87).toFixed(2));
    candles[candles.length - 1] = {
      ...last,
      close: shockClose,
      low: Number((shockClose * 0.98).toFixed(2)),
      volume: Math.round(last.volume * 3.1),
    };
  } else if (asset.sector === 'Siber Güvenlik' || asset.sector === 'Kuantum') {
    const shockClose = Number((prev.close * 1.18).toFixed(2));
    candles[candles.length - 1] = {
      ...last,
      close: shockClose,
      high: Number((shockClose * 1.02).toFixed(2)),
      volume: Math.round(last.volume * 2.9),
    };
  } else if (asset.symbol === 'ASELS.IS') {
    const shockClose = Number((prev.close * 1.06).toFixed(2));
    candles[candles.length - 1] = {
      ...last,
      close: shockClose,
      high: Number((shockClose * 1.01).toFixed(2)),
      volume: Math.round(last.volume * 2.2),
    };
  }

  return candles;
}

export async function runEventRadar(options: RadarOptions = {}): Promise<RadarReport> {
  const offline = Boolean(options.offline);
  const scope = options.watchlist ?? 'all';

  const watchlist: WatchlistAsset[] =
    scope === 'bist'
      ? BIST_EVENT_WATCHLIST
      : scope === 'global'
        ? GLOBAL_EVENT_WATCHLIST
        : [...BIST_EVENT_WATCHLIST, ...GLOBAL_EVENT_WATCHLIST];

  const events: MarketEventItem[] = [];
  if (offline) {
    events.push(...getOfflineDemoEvents());
  } else {
    const feedPromises: Array<Promise<MarketEventItem[]>> = [
      fetchArxivPapers({ maxResults: 12 }).catch(() => []),
      fetchCisaAdvisories({ maxResults: 8 }).catch(() => []),
    ];
    for (const url of options.rssUrls ?? []) {
      feedPromises.push(fetchCustomRssFeed(url, url, 8).catch(() => []));
    }
    const results = await Promise.all(feedPromises);
    for (const batch of results) {
      events.push(...batch);
    }
  }

  const alerts = analyzeMarketEvents(events);
  const anomalies: MarketAnomaly[] = [];

  if (offline) {
    for (let i = 0; i < watchlist.length; i++) {
      const asset = watchlist[i];
      const candles = buildOfflineWatchlistCandles(asset, i);
      const anomaly = detectAssetAnomaly(asset.symbol, asset.sector, candles);
      if (anomaly) anomalies.push(anomaly);
    }
  } else {
    const marketResults = await Promise.all(
      watchlist.map(async (asset) => {
        try {
          const candles = await fetchYahooCandles(asset.symbol, {
            range: '3mo',
            interval: '1d',
          });
          return detectAssetAnomaly(asset.symbol, asset.sector, candles);
        } catch {
          return null;
        }
      }),
    );
    for (const item of marketResults) {
      if (item) anomalies.push(item);
    }
  }

  anomalies.sort((a, b) => Math.abs(b.dailyReturnPct) - Math.abs(a.dailyReturnPct));
  const rotations = detectSectorRotations(anomalies);

  return {
    generatedAt: new Date().toISOString(),
    mode: offline ? 'OFFLINE' : 'LIVE',
    eventsScanned: events.length,
    alerts,
    anomalies,
    rotations,
  };
}
