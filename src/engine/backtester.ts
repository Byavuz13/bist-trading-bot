import {
  applyBuySlippage,
  applySellSlippage,
  buildPosition,
  calculateCommission,
  calculateOrderQuantity,
  evaluatePositionRisk,
  isMaxDrawdownBreached,
} from '../risk/manager.ts';
import type {
  BacktestMetrics,
  BacktestResult,
  Candle,
  EquityPoint,
  Position,
  RiskConfig,
  Strategy,
  TradeRecord,
} from '../types.ts';

export interface BacktestOptions {
  symbol: string;
  candles: readonly Candle[];
  strategy: Strategy;
  initialCapital: number;
  risk: RiskConfig;
}

function computeSharpeRatio(equityCurve: readonly EquityPoint[]): number {
  if (equityCurve.length < 3) return 0;
  const returns: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    const prev = equityCurve[i - 1].equity;
    const curr = equityCurve[i].equity;
    if (prev > 0) {
      returns.push((curr - prev) / prev);
    }
  }
  if (returns.length < 2) return 0;

  const mean = returns.reduce((acc, r) => acc + r, 0) / returns.length;
  const variance =
    returns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (returns.length - 1);
  const stdDev = Math.sqrt(variance);
  if (stdDev === 0) return 0;

  return Number(((mean / stdDev) * Math.sqrt(252)).toFixed(2));
}

export function runBacktest(options: BacktestOptions): BacktestResult {
  const { symbol, candles, strategy, initialCapital, risk } = options;
  if (candles.length < 2) {
    throw new Error('Backtest requires at least 2 candles');
  }

  let cash = initialCapital;
  let position: Position | null = null;
  let peakEquity = initialCapital;
  let maxDrawdownPct = 0;
  let haltedByDrawdown = false;
  let tradeSeq = 1;

  const trades: TradeRecord[] = [];
  const equityCurve: EquityPoint[] = [];

  const closePosition = (rawPrice: number, timestamp: string, reason: string): void => {
    if (!position) return;
    const execPrice = applySellSlippage(rawPrice, risk.slippageRate);
    const grossProceeds = position.quantity * execPrice;
    const commission = calculateCommission(grossProceeds, risk.commissionRate);
    const netProceeds = grossProceeds - commission;

    const entryCost = position.quantity * position.entryPrice + position.entryCommission;
    const pnl = netProceeds - entryCost;
    const pnlPct = entryCost > 0 ? (pnl / entryCost) * 100 : 0;

    cash += netProceeds;
    trades.push({
      id: `BT-${tradeSeq++}`,
      symbol,
      side: 'SELL',
      quantity: position.quantity,
      price: execPrice,
      commission,
      timestamp,
      reason,
      pnl: Number(pnl.toFixed(2)),
      pnlPct: Number(pnlPct.toFixed(2)),
    });
    position = null;
  };

  for (let i = 0; i < candles.length; i++) {
    const candle = candles[i];

    if (position) {
      const riskCheck = evaluatePositionRisk(position, candle, risk);
      if (riskCheck.shouldExit) {
        closePosition(
          riskCheck.exitPrice,
          candle.timestamp,
          riskCheck.description ?? riskCheck.reason ?? 'RISK_EXIT',
        );
      } else {
        const signal = strategy.evaluate({ symbol, candles, index: i });
        if (signal.action === 'SELL') {
          closePosition(candle.close, candle.timestamp, signal.reason);
        }
      }
    } else if (!haltedByDrawdown) {
      const signal = strategy.evaluate({ symbol, candles, index: i });
      if (signal.action === 'BUY') {
        const currentEquity = cash;
        const qty = calculateOrderQuantity(cash, currentEquity, candle.close, risk);
        if (qty > 0) {
          const execPrice = applyBuySlippage(candle.close, risk.slippageRate);
          const notional = qty * execPrice;
          const commission = calculateCommission(notional, risk.commissionRate);
          const totalCost = notional + commission;

          if (totalCost <= cash) {
            cash -= totalCost;
            position = buildPosition(
              symbol,
              qty,
              execPrice,
              candle.timestamp,
              commission,
              risk,
            );
            trades.push({
              id: `BT-${tradeSeq++}`,
              symbol,
              side: 'BUY',
              quantity: qty,
              price: execPrice,
              commission,
              timestamp: candle.timestamp,
              reason: signal.reason,
            });
          }
        }
      }
    }

    const markValue = position ? position.quantity * candle.close : 0;
    const equity = cash + markValue;
    if (equity > peakEquity) {
      peakEquity = equity;
    }
    const drawdownPct = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
    if (drawdownPct > maxDrawdownPct) {
      maxDrawdownPct = drawdownPct;
    }

    if (!haltedByDrawdown && isMaxDrawdownBreached(equity, peakEquity, risk.maxDrawdownPct)) {
      haltedByDrawdown = true;
      if (position) {
        closePosition(
          candle.close,
          candle.timestamp,
          `Maksimum drawdown limiti aşıldı (%${drawdownPct.toFixed(2)})`,
        );
      }
    }

    equityCurve.push({
      timestamp: candle.timestamp,
      equity: Number(equity.toFixed(2)),
      cash: Number(cash.toFixed(2)),
      drawdownPct: Number(drawdownPct.toFixed(2)),
    });
  }

  // Close any open position on the final bar for clean round-trip reporting
  if (position) {
    const lastCandle = candles[candles.length - 1];
    closePosition(lastCandle.close, lastCandle.timestamp, 'Backtest sonu kapanış');
    const lastEq = equityCurve[equityCurve.length - 1];
    if (lastEq) {
      lastEq.equity = Number(cash.toFixed(2));
      lastEq.cash = Number(cash.toFixed(2));
    }
  }

  const finalEquity = equityCurve[equityCurve.length - 1]?.equity ?? initialCapital;
  const totalReturnPct = ((finalEquity - initialCapital) / initialCapital) * 100;

  const startMs = Date.parse(candles[0].timestamp);
  const endMs = Date.parse(candles[candles.length - 1].timestamp);
  const years = Math.max(1 / 252, (endMs - startMs) / (365.25 * 24 * 3600 * 1000));
  const cagrPct =
    finalEquity > 0 ? (Math.pow(finalEquity / initialCapital, 1 / years) - 1) * 100 : -100;

  const closedTrades = trades.filter((t) => t.side === 'SELL');
  const winningTrades = closedTrades.filter((t) => (t.pnl ?? 0) > 0);
  const losingTrades = closedTrades.filter((t) => (t.pnl ?? 0) <= 0);

  const grossProfit = winningTrades.reduce((acc, t) => acc + (t.pnl ?? 0), 0);
  const grossLoss = Math.abs(losingTrades.reduce((acc, t) => acc + (t.pnl ?? 0), 0));
  const profitFactor =
    grossLoss === 0 ? (grossProfit > 0 ? 99.99 : 0) : Number((grossProfit / grossLoss).toFixed(2));

  const totalCommission = trades.reduce((acc, t) => acc + t.commission, 0);

  const metrics: BacktestMetrics = {
    initialCapital,
    finalEquity: Number(finalEquity.toFixed(2)),
    totalReturnPct: Number(totalReturnPct.toFixed(2)),
    cagrPct: Number(cagrPct.toFixed(2)),
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    sharpeRatio: computeSharpeRatio(equityCurve),
    totalTrades: closedTrades.length,
    winningTrades: winningTrades.length,
    losingTrades: losingTrades.length,
    winRatePct:
      closedTrades.length > 0
        ? Number(((winningTrades.length / closedTrades.length) * 100).toFixed(2))
        : 0,
    profitFactor,
    totalCommission: Number(totalCommission.toFixed(2)),
  };

  return {
    symbol,
    strategyName: strategy.name,
    candlesCount: candles.length,
    startDate: candles[0].timestamp,
    endDate: candles[candles.length - 1].timestamp,
    metrics,
    trades,
    equityCurve,
    haltedByDrawdown,
  };
}
