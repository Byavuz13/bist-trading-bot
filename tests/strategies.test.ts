import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateSyntheticCandles } from '../src/data/synthetic.ts';
import { normalizeBistSymbol, stripBistSuffix } from '../src/data/yahoo.ts';
import { createStrategy, listStrategies } from '../src/strategies/base.ts';
import { EmaCrossoverStrategy } from '../src/strategies/emaCrossover.ts';

describe('Strategies & BIST Symbol Helpers', () => {
  it('normalizes and strips BIST .IS suffixes', () => {
    assert.equal(normalizeBistSymbol('thyao'), 'THYAO.IS');
    assert.equal(normalizeBistSymbol('ASELS.IS'), 'ASELS.IS');
    assert.equal(stripBistSuffix('GARAN.is'), 'GARAN');
  });

  it('lists and constructs all registered strategies', () => {
    const all = listStrategies();
    assert.equal(all.length, 3);
    for (const item of all) {
      const strat = createStrategy(item.name);
      assert.equal(strat.name, item.name);
    }
  });

  it('produces at least one BUY and SELL signal on cyclic synthetic data', () => {
    const candles = generateSyntheticCandles({ bars: 260, startPrice: 100, seed: 42 });
    const strategy = new EmaCrossoverStrategy({ fastPeriod: 5, slowPeriod: 15, rsiBuyMax: 85 });

    const actions = new Set<string>();
    for (let i = 0; i < candles.length; i++) {
      const sig = strategy.evaluate({ symbol: 'THYAO', candles, index: i });
      actions.add(sig.action);
    }

    assert.ok(actions.has('HOLD'));
    assert.ok(actions.has('BUY'));
    assert.ok(actions.has('SELL'));
  });
});
