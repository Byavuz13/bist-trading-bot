import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG } from '../src/config.ts';
import { loadCandlesFromCsv, saveCandlesToCsv } from '../src/data/csv.ts';
import { generateSyntheticCandles } from '../src/data/synthetic.ts';
import { runBacktest } from '../src/engine/backtester.ts';
import { PaperBroker } from '../src/engine/paperBroker.ts';
import { createStrategy } from '../src/strategies/base.ts';
import type { Candle, Strategy } from '../src/types.ts';

describe('Backtester, CSV & PaperBroker', () => {
  it('runs a full backtest and returns valid metrics & equity curve', () => {
    const candles = generateSyntheticCandles({ bars: 260, startPrice: 100, seed: 7 });
    const strategy = createStrategy('ema-crossover');

    const result = runBacktest({
      symbol: 'THYAO',
      candles,
      strategy,
      initialCapital: 100_000,
      risk: DEFAULT_CONFIG.risk,
    });

    assert.equal(result.candlesCount, 260);
    assert.equal(result.equityCurve.length, 260);
    assert.ok(result.metrics.finalEquity > 0);
    assert.ok(result.metrics.maxDrawdownPct >= 0);
    assert.ok(result.metrics.totalTrades >= 1);
  });

  it('saves and reloads OHLCV candles via CSV', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'bist-csv-'));
    try {
      const file = join(dir, 'THYAO.csv');
      const candles = generateSyntheticCandles({ bars: 15, startPrice: 250, seed: 9 });
      await saveCandlesToCsv(file, candles);
      const loaded = await loadCandlesFromCsv(file);
      assert.equal(loaded.length, 15);
      assert.equal(loaded[0].close, candles[0].close);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('persists PaperBroker state across buy and sell steps', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'bist-paper-'));
    try {
      const portfolioFile = join(dir, 'portfolio.json');
      const broker = new PaperBroker(portfolioFile, 100_000);

      const buyThenSellStrategy: Strategy = {
        name: 'test-stub',
        description: 'test',
        minBars: 1,
        evaluate({ index }) {
          if (index === 0) return { action: 'BUY', reason: 'test buy', confidence: 1 };
          return { action: 'SELL', reason: 'test sell', confidence: 1 };
        },
      };

      const bar1: Candle = {
        timestamp: '2026-01-02T00:00:00Z',
        open: 100,
        high: 101,
        low: 99,
        close: 100,
        volume: 1000,
      };
      const bar2: Candle = {
        timestamp: '2026-01-03T00:00:00Z',
        open: 110,
        high: 111,
        low: 109,
        close: 110,
        volume: 1000,
      };

      const step1 = broker.step({ THYAO: [bar1] }, buyThenSellStrategy, DEFAULT_CONFIG.risk);
      assert.equal(step1.executedTrades.length, 1);
      assert.equal(step1.executedTrades[0].side, 'BUY');
      await broker.save();

      const reloaded = new PaperBroker(portfolioFile, 100_000);
      await reloaded.load();
      assert.ok(reloaded.state.positions.THYAO);

      const step2 = reloaded.step({ THYAO: [bar1, bar2] }, buyThenSellStrategy, DEFAULT_CONFIG.risk);
      assert.equal(step2.executedTrades.length, 1);
      assert.equal(step2.executedTrades[0].side, 'SELL');
      assert.ok((step2.executedTrades[0].pnl ?? 0) > 0);
      assert.equal(reloaded.state.positions.THYAO, undefined);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
