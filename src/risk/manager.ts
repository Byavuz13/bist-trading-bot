import type { Candle, ExitReason, Position, RiskConfig } from '../types.ts';

export interface RiskExitCheck {
  shouldExit: boolean;
  exitPrice: number;
  reason?: ExitReason;
  description?: string;
}

export function applyBuySlippage(price: number, slippageRate: number): number {
  return Number((price * (1 + slippageRate)).toFixed(4));
}

export function applySellSlippage(price: number, slippageRate: number): number {
  return Number((price * (1 - slippageRate)).toFixed(4));
}

export function calculateCommission(notional: number, commissionRate: number): number {
  return Number((notional * commissionRate).toFixed(4));
}

/**
 * Calculates integer BIST lot quantity respecting maxPositionPct and available cash
 * after accounting for buy commission and slippage.
 */
export function calculateOrderQuantity(
  availableCash: number,
  totalEquity: number,
  marketPrice: number,
  risk: RiskConfig,
): number {
  if (availableCash <= 0 || totalEquity <= 0 || marketPrice <= 0) return 0;

  const execPrice = applyBuySlippage(marketPrice, risk.slippageRate);
  const maxAllocation = Math.min(availableCash, totalEquity * risk.maxPositionPct);
  const costPerShare = execPrice * (1 + risk.commissionRate);

  if (costPerShare <= 0) return 0;
  const qty = Math.floor(maxAllocation / costPerShare);
  return Math.max(0, qty);
}

export function buildPosition(
  symbol: string,
  quantity: number,
  execPrice: number,
  timestamp: string,
  commission: number,
  risk: RiskConfig,
): Position {
  const stopLossPrice =
    risk.stopLossPct > 0 ? Number((execPrice * (1 - risk.stopLossPct)).toFixed(4)) : 0;
  const takeProfitPrice =
    risk.takeProfitPct > 0
      ? Number((execPrice * (1 + risk.takeProfitPct)).toFixed(4))
      : Number.POSITIVE_INFINITY;

  return {
    symbol,
    quantity,
    entryPrice: execPrice,
    entryTimestamp: timestamp,
    highestPrice: execPrice,
    stopLossPrice,
    takeProfitPrice,
    entryCommission: commission,
  };
}

/**
 * Evaluates intra-bar or close-price risk exits (Stop-Loss, Trailing Stop, Take-Profit).
 * Conservative priority: Stop-Loss / Trailing Stop checked before Take-Profit on the same bar.
 */
export function evaluatePositionRisk(
  position: Position,
  candle: Candle,
  risk: RiskConfig,
): RiskExitCheck {
  if (candle.high > position.highestPrice) {
    position.highestPrice = candle.high;
  }

  const trailingStopPrice =
    risk.trailingStopPct > 0
      ? Number((position.highestPrice * (1 - risk.trailingStopPct)).toFixed(4))
      : 0;

  const effectiveStop = Math.max(position.stopLossPrice, trailingStopPrice);

  if (effectiveStop > 0 && candle.low <= effectiveStop) {
    const isTrailing = trailingStopPrice > position.stopLossPrice;
    const triggerPrice = Math.min(candle.open, effectiveStop);
    return {
      shouldExit: true,
      exitPrice: triggerPrice > 0 ? triggerPrice : effectiveStop,
      reason: isTrailing ? 'TRAILING_STOP' : 'STOP_LOSS',
      description: isTrailing
        ? `İz süren stop tetiklendi (${effectiveStop.toFixed(2)} TRY)`
        : `Stop-Loss tetiklendi (${effectiveStop.toFixed(2)} TRY)`,
    };
  }

  if (Number.isFinite(position.takeProfitPrice) && candle.high >= position.takeProfitPrice) {
    const triggerPrice = Math.max(candle.open, position.takeProfitPrice);
    return {
      shouldExit: true,
      exitPrice: triggerPrice,
      reason: 'TAKE_PROFIT',
      description: `Take-Profit hedefi gerçekleşti (${position.takeProfitPrice.toFixed(2)} TRY)`,
    };
  }

  return { shouldExit: false, exitPrice: candle.close };
}

export function isMaxDrawdownBreached(
  currentEquity: number,
  peakEquity: number,
  maxDrawdownPct: number,
): boolean {
  if (maxDrawdownPct <= 0 || peakEquity <= 0) return false;
  const drawdown = (peakEquity - currentEquity) / peakEquity;
  return drawdown >= maxDrawdownPct;
}
