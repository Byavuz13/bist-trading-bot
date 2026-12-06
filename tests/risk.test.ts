import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../src/config.ts';
import {
  buildPosition,
  calculateOrderQuantity,
  evaluatePositionRisk,
  isMaxDrawdownBreached,
} from '../src/risk/manager.ts';
import type { Candle } from '../src/types.ts';

describe('Risk Manager', () => {
  it('sizes positions in integer lots respecting maxPositionPct and commission', () => {
    const risk = { ...DEFAULT_CONFIG.risk, maxPositionPct: 0.25, commissionRate: 0.002, slippageRate: 0 };
    const qty = calculateOrderQuantity(100_000, 100_000, 100, risk);
    // Max allocation = 25,000; cost per share = 100.2 -> floor(25000 / 100.2) = 249
    assert.equal(qty, 249);
  });

  it('triggers Stop-Loss when candle low hits stopLossPrice', () => {
    const risk = { ...DEFAULT_CONFIG.risk, stopLossPct: 0.05, trailingStopPct: 0, takeProfitPct: 0.15 };
    const pos = buildPosition('THYAO', 100, 100, '2026-01-01T00:00:00Z', 20, risk);
    const bar: Candle = {
      timestamp: '2026-01-02T00:00:00Z',
      open: 99,
      high: 100,
      low: 94,
      close: 95,
      volume: 1000,
    };

    const res = evaluatePositionRisk(pos, bar, risk);
    assert.equal(res.shouldExit, true);
    assert.equal(res.reason, 'STOP_LOSS');
    assert.equal(res.exitPrice, 95);
  });

  it('triggers Trailing Stop after new high', () => {
    const risk = { ...DEFAULT_CONFIG.risk, stopLossPct: 0.05, trailingStopPct: 0.04, takeProfitPct: 0.30 };
    const pos = buildPosition('ASELS', 100, 100, '2026-01-01T00:00:00Z', 20, risk);

    const rallyBar: Candle = {
      timestamp: '2026-01-02T00:00:00Z',
      open: 102,
      high: 120,
      low: 116,
      close: 118,
      volume: 1000,
    };
    const res1 = evaluatePositionRisk(pos, rallyBar, risk);
    assert.equal(res1.shouldExit, false);
    assert.equal(pos.highestPrice, 120);

    // Trailing stop is now 120 * 0.96 = 115.2
    const pullbackBar: Candle = {
      timestamp: '2026-01-03T00:00:00Z',
      open: 117,
      high: 118,
      low: 114,
      close: 115,
      volume: 1000,
    };
    const res2 = evaluatePositionRisk(pos, pullbackBar, risk);
    assert.equal(res2.shouldExit, true);
    assert.equal(res2.reason, 'TRAILING_STOP');
    assert.equal(res2.exitPrice, 115.2);
  });

  it('detects max drawdown breach', () => {
    assert.equal(isMaxDrawdownBreached(79_000, 100_000, 0.20), true);
    assert.equal(isMaxDrawdownBreached(85_000, 100_000, 0.20), false);
  });
});
