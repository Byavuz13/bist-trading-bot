export type SignalAction = 'BUY' | 'SELL' | 'HOLD';

export interface Candle {
  timestamp: string; // ISO-8601 UTC/date string
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface StrategySignal {
  action: SignalAction;
  reason: string;
  confidence: number; // 0..1
  indicators?: Record<string, number | null>;
}

export interface StrategyContext {
  symbol: string;
  candles: readonly Candle[];
  index: number;
}

export interface Strategy {
  readonly name: string;
  readonly description: string;
  readonly minBars: number;
  evaluate(ctx: StrategyContext): StrategySignal;
}

export interface RiskConfig {
  maxPositionPct: number; // Max equity per position (e.g. 0.25 = 25%)
  stopLossPct: number; // e.g. 0.05 = 5%
  takeProfitPct: number; // e.g. 0.12 = 12%
  trailingStopPct: number; // e.g. 0.04 = 4%, 0 disables
  maxDrawdownPct: number; // Portfolio circuit breaker (e.g. 0.20 = 20%)
  commissionRate: number; // e.g. 0.002 (binde 2)
  slippageRate: number; // e.g. 0.0005
}

export interface BotConfig {
  symbols: string[];
  strategy: string;
  initialCapital: number;
  range: string;
  interval: string;
  portfolioFile: string;
  pollIntervalSec: number;
  risk: RiskConfig;
}

export interface Position {
  symbol: string;
  quantity: number; // Integer BIST lot/share count
  entryPrice: number;
  entryTimestamp: string;
  highestPrice: number;
  stopLossPrice: number;
  takeProfitPrice: number;
  entryCommission: number;
}

export type ExitReason =
  | 'SIGNAL'
  | 'STOP_LOSS'
  | 'TAKE_PROFIT'
  | 'TRAILING_STOP'
  | 'END_OF_BACKTEST';

export interface TradeRecord {
  id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  price: number;
  commission: number;
  timestamp: string;
  reason: string;
  pnl?: number;
  pnlPct?: number;
}

export interface EquityPoint {
  timestamp: string;
  equity: number;
  cash: number;
  drawdownPct: number;
}

export interface BacktestMetrics {
  initialCapital: number;
  finalEquity: number;
  totalReturnPct: number;
  cagrPct: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRatePct: number;
  profitFactor: number;
  totalCommission: number;
}

export interface BacktestResult {
  symbol: string;
  strategyName: string;
  candlesCount: number;
  startDate: string;
  endDate: string;
  metrics: BacktestMetrics;
  trades: TradeRecord[];
  equityCurve: EquityPoint[];
  haltedByDrawdown: boolean;
}

export interface PaperPortfolioState {
  createdAt: string;
  updatedAt: string;
  initialCapital: number;
  cash: number;
  peakEquity: number;
  halted: boolean;
  positions: Record<string, Position>;
  trades: TradeRecord[];
}
