import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import type { BotConfig } from './types.ts';

export const DEFAULT_BIST_SYMBOLS = ['THYAO', 'ASELS', 'GARAN'];

export const DEFAULT_CONFIG: BotConfig = {
  symbols: DEFAULT_BIST_SYMBOLS,
  strategy: 'ema-crossover',
  initialCapital: 100_000,
  range: '1y',
  interval: '1d',
  portfolioFile: 'portfolio.json',
  pollIntervalSec: 60,
  risk: {
    maxPositionPct: 0.25,
    stopLossPct: 0.05,
    takeProfitPct: 0.12,
    trailingStopPct: 0.04,
    maxDrawdownPct: 0.20,
    commissionRate: 0.002,
    slippageRate: 0.0005,
  },
};

function parsePositiveNumber(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export async function loadEnvFile(envPath = '.env'): Promise<Record<string, string>> {
  if (!existsSync(envPath)) return {};
  const content = await readFile(envPath, 'utf8');
  const vars: Record<string, string> = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
    vars[key] = val;
  }
  return vars;
}

export async function loadConfig(envPath = '.env'): Promise<BotConfig> {
  const fileEnv = await loadEnvFile(envPath);
  const env = { ...fileEnv, ...process.env };

  const symbolsRaw = env.BIST_SYMBOLS;
  const symbols = symbolsRaw
    ? symbolsRaw
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
    : [...DEFAULT_CONFIG.symbols];

  return {
    symbols,
    strategy: env.BIST_STRATEGY?.trim() || DEFAULT_CONFIG.strategy,
    initialCapital: parsePositiveNumber(env.BIST_INITIAL_CAPITAL, DEFAULT_CONFIG.initialCapital),
    range: env.BIST_RANGE?.trim() || DEFAULT_CONFIG.range,
    interval: env.BIST_INTERVAL?.trim() || DEFAULT_CONFIG.interval,
    portfolioFile: env.BIST_PORTFOLIO_FILE?.trim() || DEFAULT_CONFIG.portfolioFile,
    pollIntervalSec: parsePositiveNumber(env.BIST_POLL_INTERVAL_SEC, DEFAULT_CONFIG.pollIntervalSec),
    risk: {
      maxPositionPct: parsePositiveNumber(env.BIST_MAX_POSITION_PCT, DEFAULT_CONFIG.risk.maxPositionPct),
      stopLossPct: parsePositiveNumber(env.BIST_STOP_LOSS_PCT, DEFAULT_CONFIG.risk.stopLossPct),
      takeProfitPct: parsePositiveNumber(env.BIST_TAKE_PROFIT_PCT, DEFAULT_CONFIG.risk.takeProfitPct),
      trailingStopPct: parsePositiveNumber(env.BIST_TRAILING_STOP_PCT, DEFAULT_CONFIG.risk.trailingStopPct),
      maxDrawdownPct: parsePositiveNumber(env.BIST_MAX_DRAWDOWN_PCT, DEFAULT_CONFIG.risk.maxDrawdownPct),
      commissionRate: parsePositiveNumber(env.BIST_COMMISSION_RATE, DEFAULT_CONFIG.risk.commissionRate),
      slippageRate: parsePositiveNumber(env.BIST_SLIPPAGE_RATE, DEFAULT_CONFIG.risk.slippageRate),
    },
  };
}

/**
 * Checks whether Borsa İstanbul equity market is open (Mon-Fri, 10:00-18:00 Europe/Istanbul).
 */
export function isBistMarketOpen(date: Date = new Date()): boolean {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Istanbul',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    map[part.type] = part.value;
  }

  const weekday = map.weekday;
  if (weekday === 'Sat' || weekday === 'Sun') return false;

  const hour = Number(map.hour);
  const minute = Number(map.minute);
  const totalMinutes = hour * 60 + minute;

  // Continuous trading session 10:00 - 18:00 TRT
  return totalMinutes >= 10 * 60 && totalMinutes < 18 * 60;
}
