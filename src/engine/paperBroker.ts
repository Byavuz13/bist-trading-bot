import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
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
  Candle,
  PaperPortfolioState,
  RiskConfig,
  Strategy,
  TradeRecord,
} from '../types.ts';

export interface PaperStepReport {
  timestamp: string;
  equity: number;
  cash: number;
  drawdownPct: number;
  halted: boolean;
  executedTrades: TradeRecord[];
  signals: Array<{ symbol: string; action: string; price: number; reason: string }>;
}

export class PaperBroker {
  state: PaperPortfolioState;
  readonly portfolioFile: string;

  constructor(portfolioFile: string, initialCapital: number) {
    this.portfolioFile = portfolioFile;
    const now = new Date().toISOString();
    this.state = {
      createdAt: now,
      updatedAt: now,
      initialCapital,
      cash: initialCapital,
      peakEquity: initialCapital,
      halted: false,
      positions: {},
      trades: [],
    };
  }

  async load(): Promise<void> {
    if (!existsSync(this.portfolioFile)) return;
    const raw = await readFile(this.portfolioFile, 'utf8');
    this.state = JSON.parse(raw) as PaperPortfolioState;
  }

  async save(): Promise<void> {
    await mkdir(dirname(this.portfolioFile), { recursive: true });
    this.state.updatedAt = new Date().toISOString();
    await writeFile(this.portfolioFile, JSON.stringify(this.state, null, 2) + '\n', 'utf8');
  }

  computeEquity(latestPrices: Record<string, number>): number {
    let holdingsValue = 0;
    for (const [symbol, pos] of Object.entries(this.state.positions)) {
      const price = latestPrices[symbol] ?? pos.entryPrice;
      holdingsValue += pos.quantity * price;
    }
    return Number((this.state.cash + holdingsValue).toFixed(2));
  }

  step(
    candlesBySymbol: Record<string, readonly Candle[]>,
    strategy: Strategy,
    risk: RiskConfig,
  ): PaperStepReport {
    const now = new Date().toISOString();
    const latestPrices: Record<string, number> = {};
    const executedTrades: TradeRecord[] = [];
    const signals: Array<{ symbol: string; action: string; price: number; reason: string }> = [];

    for (const [symbol, candles] of Object.entries(candlesBySymbol)) {
      if (candles.length === 0) continue;
      const lastIndex = candles.length - 1;
      const lastCandle = candles[lastIndex];
      latestPrices[symbol] = lastCandle.close;

      const existingPos = this.state.positions[symbol];
      if (existingPos) {
        const riskExit = evaluatePositionRisk(existingPos, lastCandle, risk);
        if (riskExit.shouldExit) {
          const trade = this.sellPosition(
            symbol,
            riskExit.exitPrice,
            lastCandle.timestamp,
            riskExit.description ?? riskExit.reason ?? 'RISK_EXIT',
            risk,
          );
          if (trade) executedTrades.push(trade);
          signals.push({
            symbol,
            action: 'SELL',
            price: lastCandle.close,
            reason: trade?.reason ?? 'Risk çıkışı',
          });
          continue;
        }
      }

      const signal = strategy.evaluate({ symbol, candles, index: lastIndex });
      signals.push({
        symbol,
        action: signal.action,
        price: lastCandle.close,
        reason: signal.reason,
      });

      if (existingPos && signal.action === 'SELL') {
        const trade = this.sellPosition(
          symbol,
          lastCandle.close,
          lastCandle.timestamp,
          signal.reason,
          risk,
        );
        if (trade) executedTrades.push(trade);
      } else if (!existingPos && !this.state.halted && signal.action === 'BUY') {
        const totalEquity = this.computeEquity(latestPrices);
        const qty = calculateOrderQuantity(this.state.cash, totalEquity, lastCandle.close, risk);
        if (qty > 0) {
          const execPrice = applyBuySlippage(lastCandle.close, risk.slippageRate);
          const notional = qty * execPrice;
          const commission = calculateCommission(notional, risk.commissionRate);
          const totalCost = notional + commission;

          if (totalCost <= this.state.cash) {
            this.state.cash = Number((this.state.cash - totalCost).toFixed(4));
            this.state.positions[symbol] = buildPosition(
              symbol,
              qty,
              execPrice,
              lastCandle.timestamp,
              commission,
              risk,
            );
            const trade: TradeRecord = {
              id: `PP-${this.state.trades.length + 1}`,
              symbol,
              side: 'BUY',
              quantity: qty,
              price: execPrice,
              commission,
              timestamp: lastCandle.timestamp,
              reason: signal.reason,
            };
            this.state.trades.push(trade);
            executedTrades.push(trade);
          }
        }
      }
    }

    const equity = this.computeEquity(latestPrices);
    if (equity > this.state.peakEquity) {
      this.state.peakEquity = equity;
    }
    const drawdownPct =
      this.state.peakEquity > 0
        ? Number((((this.state.peakEquity - equity) / this.state.peakEquity) * 100).toFixed(2))
        : 0;

    if (!this.state.halted && isMaxDrawdownBreached(equity, this.state.peakEquity, risk.maxDrawdownPct)) {
      this.state.halted = true;
    }

    return {
      timestamp: now,
      equity,
      cash: Number(this.state.cash.toFixed(2)),
      drawdownPct,
      halted: this.state.halted,
      executedTrades,
      signals,
    };
  }

  private sellPosition(
    symbol: string,
    rawPrice: number,
    timestamp: string,
    reason: string,
    risk: RiskConfig,
  ): TradeRecord | null {
    const pos = this.state.positions[symbol];
    if (!pos) return null;

    const execPrice = applySellSlippage(rawPrice, risk.slippageRate);
    const grossProceeds = pos.quantity * execPrice;
    const commission = calculateCommission(grossProceeds, risk.commissionRate);
    const netProceeds = grossProceeds - commission;

    const entryCost = pos.quantity * pos.entryPrice + pos.entryCommission;
    const pnl = netProceeds - entryCost;
    const pnlPct = entryCost > 0 ? (pnl / entryCost) * 100 : 0;

    this.state.cash = Number((this.state.cash + netProceeds).toFixed(4));
    delete this.state.positions[symbol];

    const trade: TradeRecord = {
      id: `PP-${this.state.trades.length + 1}`,
      symbol,
      side: 'SELL',
      quantity: pos.quantity,
      price: execPrice,
      commission,
      timestamp,
      reason,
      pnl: Number(pnl.toFixed(2)),
      pnlPct: Number(pnlPct.toFixed(2)),
    };
    this.state.trades.push(trade);
    return trade;
  }
}
