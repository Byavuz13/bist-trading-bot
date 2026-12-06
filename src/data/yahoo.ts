import type { Candle } from '../types.ts';

export function normalizeBistSymbol(symbol: string): string {
  const cleaned = symbol.trim().toUpperCase();
  if (!cleaned) {
    throw new Error('Symbol cannot be empty');
  }
  if (cleaned.includes('.')) {
    return cleaned;
  }
  return `${cleaned}.IS`;
}

export function stripBistSuffix(symbol: string): string {
  return symbol.trim().toUpperCase().replace(/\.IS$/i, '');
}

export interface YahooChartOptions {
  range?: string;
  interval?: string;
  fetchImpl?: typeof fetch;
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        currency?: string;
        regularMarketPrice?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
    error?: {
      code?: string;
      description?: string;
    } | null;
  };
}

export async function fetchBistCandles(
  symbol: string,
  options: YahooChartOptions = {},
): Promise<Candle[]> {
  return fetchYahooCandles(normalizeBistSymbol(symbol), options);
}

export async function fetchYahooCandles(
  exactSymbol: string,
  options: YahooChartOptions = {},
): Promise<Candle[]> {
  const normalized = exactSymbol.trim().toUpperCase();
  if (!normalized) {
    throw new Error('Symbol cannot be empty');
  }
  const range = options.range ?? '1y';
  const interval = options.interval ?? '1d';
  const fetchFn = options.fetchImpl ?? fetch;

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    normalized,
  )}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}`;

  const response = await fetchFn(url, {
    headers: {
      'User-Agent': 'bist-trading-bot/1.0 (+https://github.com)',
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(
      `Yahoo Finance HTTP ${response.status} for ${normalized}: ${response.statusText}`,
    );
  }

  const payload = (await response.json()) as YahooChartResponse;
  const chartError = payload.chart?.error;
  if (chartError) {
    throw new Error(
      `Yahoo Finance error for ${normalized}: ${chartError.code ?? 'UNKNOWN'} - ${
        chartError.description ?? ''
      }`,
    );
  }

  const result = payload.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const quote = result?.indicators?.quote?.[0];

  if (!result || timestamps.length === 0 || !quote) {
    throw new Error(`No candle data returned for ${normalized}`);
  }

  const candles: Candle[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    const open = quote.open?.[i];
    const high = quote.high?.[i];
    const low = quote.low?.[i];
    const close = quote.close?.[i];
    const volume = quote.volume?.[i] ?? 0;

    if (
      ts == null ||
      open == null ||
      high == null ||
      low == null ||
      close == null ||
      !Number.isFinite(close) ||
      close <= 0
    ) {
      continue;
    }

    candles.push({
      timestamp: new Date(ts * 1000).toISOString(),
      open: Number(open.toFixed(4)),
      high: Number(high.toFixed(4)),
      low: Number(low.toFixed(4)),
      close: Number(close.toFixed(4)),
      volume: Number.isFinite(volume) && volume >= 0 ? Math.round(volume) : 0,
    });
  }

  if (candles.length === 0) {
    throw new Error(`All returned bars were invalid/empty for ${normalized}`);
  }

  return candles;
}
