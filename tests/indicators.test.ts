import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bollingerBands, ema, macd, rsi, sma } from '../src/indicators/technical.ts';

describe('Technical Indicators', () => {
  it('computes SMA accurately', () => {
    const out = sma([10, 20, 30, 40, 50], 3);
    assert.deepEqual(out, [null, null, 20, 30, 40]);
  });

  it('computes EMA with SMA seed', () => {
    const out = ema([10, 11, 12, 13, 14], 3);
    assert.equal(out[0], null);
    assert.equal(out[1], null);
    assert.equal(out[2], 11);
    assert.ok(out[3]! > 11 && out[3]! < 13);
    assert.ok(out[4]! > out[3]!);
  });

  it('computes RSI within [0, 100] and reflects uptrend/downtrend', () => {
    const rising = Array.from({ length: 20 }, (_, i) => 100 + i * 2);
    const risingRsi = rsi(rising, 14);
    assert.equal(risingRsi[13], null);
    assert.equal(risingRsi[19], 100);

    const falling = Array.from({ length: 20 }, (_, i) => 200 - i * 2);
    const fallingRsi = rsi(falling, 14);
    assert.equal(fallingRsi[19], 0);
  });

  it('computes MACD line, signal, and histogram', () => {
    const prices = Array.from({ length: 50 }, (_, i) => 100 + Math.sin(i / 4) * 5 + i * 0.4);
    const out = macd(prices, 12, 26, 9);
    assert.equal(out.length, prices.length);
    assert.equal(out[24].macd, null);
    assert.notEqual(out[49].macd, null);
    assert.notEqual(out[49].signal, null);
    assert.notEqual(out[49].histogram, null);
  });

  it('computes Bollinger Bands ordering upper >= middle >= lower', () => {
    const prices = Array.from({ length: 25 }, (_, i) => 50 + (i % 5));
    const bands = bollingerBands(prices, 20, 2);
    const last = bands[24];
    assert.ok(last.upper !== null && last.middle !== null && last.lower !== null);
    assert.ok(last.upper! > last.middle!);
    assert.ok(last.middle! > last.lower!);
  });
});
