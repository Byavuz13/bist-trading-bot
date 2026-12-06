export function sma(values: readonly number[], period: number): Array<number | null> {
  if (period <= 0) throw new Error('SMA period must be positive');
  const result: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return result;

  let windowSum = 0;
  for (let i = 0; i < values.length; i++) {
    windowSum += values[i];
    if (i >= period) {
      windowSum -= values[i - period];
    }
    if (i >= period - 1) {
      result[i] = windowSum / period;
    }
  }
  return result;
}

export function ema(values: readonly number[], period: number): Array<number | null> {
  if (period <= 0) throw new Error('EMA period must be positive');
  const result: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return result;

  let seedSum = 0;
  for (let i = 0; i < period; i++) {
    seedSum += values[i];
  }
  let prevEma = seedSum / period;
  result[period - 1] = prevEma;

  const multiplier = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    prevEma = (values[i] - prevEma) * multiplier + prevEma;
    result[i] = prevEma;
  }
  return result;
}

/**
 * Wilder's Relative Strength Index (RSI).
 */
export function rsi(values: readonly number[], period = 14): Array<number | null> {
  if (period <= 0) throw new Error('RSI period must be positive');
  const result: Array<number | null> = new Array(values.length).fill(null);
  if (values.length <= period) return result;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    if (avgLoss === 0) {
      result[i] = avgGain === 0 ? 50 : 100;
    } else {
      const rs = avgGain / avgLoss;
      result[i] = 100 - 100 / (1 + rs);
    }
  }

  return result;
}

export interface MacdPoint {
  macd: number | null;
  signal: number | null;
  histogram: number | null;
}

export function macd(
  values: readonly number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9,
): MacdPoint[] {
  if (fastPeriod >= slowPeriod) {
    throw new Error('MACD fastPeriod must be smaller than slowPeriod');
  }

  const fast = ema(values, fastPeriod);
  const slow = ema(values, slowPeriod);
  const macdLine: Array<number | null> = values.map((_, i) => {
    const f = fast[i];
    const s = slow[i];
    return f !== null && s !== null ? f - s : null;
  });

  const validMacdValues: number[] = [];
  const validIndices: number[] = [];
  for (let i = 0; i < macdLine.length; i++) {
    const val = macdLine[i];
    if (val !== null) {
      validMacdValues.push(val);
      validIndices.push(i);
    }
  }

  const signalOnValid = ema(validMacdValues, signalPeriod);
  const signalLine: Array<number | null> = new Array(values.length).fill(null);
  for (let k = 0; k < validIndices.length; k++) {
    signalLine[validIndices[k]] = signalOnValid[k];
  }

  return values.map((_, i) => {
    const m = macdLine[i];
    const s = signalLine[i];
    return {
      macd: m,
      signal: s,
      histogram: m !== null && s !== null ? m - s : null,
    };
  });
}

export interface BollingerPoint {
  middle: number | null;
  upper: number | null;
  lower: number | null;
}

export function bollingerBands(
  values: readonly number[],
  period = 20,
  stdDevMultiplier = 2,
): BollingerPoint[] {
  const middle = sma(values, period);
  return values.map((_, i) => {
    const mid = middle[i];
    if (mid === null) return { middle: null, upper: null, lower: null };

    let varianceSum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = values[j] - mid;
      varianceSum += diff * diff;
    }
    const stdDev = Math.sqrt(varianceSum / period);
    return {
      middle: mid,
      upper: mid + stdDevMultiplier * stdDev,
      lower: mid - stdDevMultiplier * stdDev,
    };
  });
}
