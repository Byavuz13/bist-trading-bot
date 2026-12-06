import { parseArgs } from 'node:util';
import { isBistMarketOpen, loadConfig } from './config.ts';
import { loadCandlesFromCsv, saveCandlesToCsv } from './data/csv.ts';
import { generateSyntheticCandles } from './data/synthetic.ts';
import { fetchBistCandles, stripBistSuffix } from './data/yahoo.ts';
import { runBacktest } from './engine/backtester.ts';
import { PaperBroker } from './engine/paperBroker.ts';
import { createStrategy, listStrategies } from './strategies/base.ts';
import type { Candle } from './types.ts';

function printHelp(): void {
  console.log(`
BIST Trading Bot (Borsa İstanbul Algoritmik Alım-Satım & Backtest Botu)
* Yatırım tavsiyesi değildir. Eğitim ve simülasyon amaçlıdır.

Kullanım:
  node src/cli.ts <komut> [seçenekler]

Komutlar:
  strategies   Mevcut stratejileri listeler
  backtest     Geçmiş verilerle strateji testi çalıştırır
  signal       Hisseler için güncel AL/SAT/BEKLE sinyali üretir
  paper        Sanal portföy (Paper Trading) ile simülasyon çalıştırır
  fetch        Yahoo Finance (.IS) üzerinden CSV mum verisi indirir

Ortak Seçenekler:
  --symbol <KOD>          Tek hisse kodu (örn. THYAO)
  --symbols <KOD1,KOD2>   Çoklu hisse kodları (örn. THYAO,ASELS,GARAN)
  --strategy <AD>         ema-crossover | rsi-mean-reversion | macd-momentum
  --range <SÜRE>          Yahoo Finance aralığı (varsayılan: 1y)
  --interval <PERİYOT>    Mum periyodu: 1d, 1h, 15m (varsayılan: 1d)
  --capital <TL>          Başlangıç sermayesi TRY (varsayılan: 100000)
  --csv <DOSYA>           Yerel CSV dosyasından veri oku
  --out <DOSYA>           fetch komutu için çıktı CSV dosyası
  --portfolio <DOSYA>     Paper portföy JSON dosyası (varsayılan: portfolio.json)
  --offline               İnternet olmadan deterministik sentetik BIST verisi kullan
  --once                  Paper modunda tek tur çalıştır ve çık
  --ignore-market-hours   BIST seans saatleri dışında da paper kontrolü yap
  --help, -h              Yardım mesajını gösterir
`);
}

async function resolveCandles(
  symbol: string,
  opts: { csv?: string; offline?: boolean; range: string; interval: string },
  seedOffset = 0,
): Promise<{ candles: Candle[]; source: string }> {
  if (opts.csv) {
    const candles = await loadCandlesFromCsv(opts.csv);
    return { candles, source: `CSV (${opts.csv})` };
  }
  if (opts.offline) {
    const candles = generateSyntheticCandles({
      bars: 260,
      startPrice: 120 + seedOffset * 35,
      seed: 42 + seedOffset * 17,
    });
    return { candles, source: 'Sentetik Demo Verisi (--offline)' };
  }
  const candles = await fetchBistCandles(symbol, {
    range: opts.range,
    interval: opts.interval,
  });
  return { candles, source: `Yahoo Finance (${stripBistSuffix(symbol)}.IS)` };
}

function formatMoney(val: number): string {
  return `${val.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TRY`;
}

async function runCli(): Promise<void> {
  const rawArgs = process.argv.slice(2);
  const command = rawArgs[0] && !rawArgs[0].startsWith('-') ? rawArgs[0] : 'help';
  const restArgs = rawArgs[0] && !rawArgs[0].startsWith('-') ? rawArgs.slice(1) : rawArgs;

  const { values } = parseArgs({
    args: restArgs,
    options: {
      symbol: { type: 'string' },
      symbols: { type: 'string' },
      strategy: { type: 'string' },
      range: { type: 'string' },
      interval: { type: 'string' },
      capital: { type: 'string' },
      csv: { type: 'string' },
      out: { type: 'string' },
      portfolio: { type: 'string' },
      offline: { type: 'boolean', default: false },
      once: { type: 'boolean', default: false },
      'ignore-market-hours': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
    allowPositionals: true,
  });

  if (values.help || command === 'help') {
    printHelp();
    return;
  }

  const config = await loadConfig();
  const strategyName = values.strategy ?? config.strategy;
  const range = values.range ?? config.range;
  const interval = values.interval ?? config.interval;
  const capital = values.capital ? Number(values.capital) : config.initialCapital;
  const symbols = values.symbols
    ? values.symbols
        .split(',')
        .map((s) => stripBistSuffix(s))
        .filter(Boolean)
    : values.symbol
      ? [stripBistSuffix(values.symbol)]
      : config.symbols.map(stripBistSuffix);

  if (command === 'strategies') {
    console.log('\nMevcut Stratejiler:');
    for (const s of listStrategies()) {
      console.log(`- ${s.name} (min ${s.minBars} bar): ${s.description}`);
    }
    return;
  }

  if (command === 'fetch') {
    const symbol = symbols[0];
    const outPath = values.out ?? `data/${symbol}.csv`;
    const candles = await fetchBistCandles(symbol, { range, interval });
    await saveCandlesToCsv(outPath, candles);
    console.log(`${symbol} için ${candles.length} adet mum verisi ${outPath} dosyasına kaydedildi.`);
    return;
  }

  if (command === 'backtest') {
    const symbol = symbols[0];
    const strategy = createStrategy(strategyName);
    const { candles, source } = await resolveCandles(symbol, {
      csv: values.csv,
      offline: values.offline,
      range,
      interval,
    });

    const result = runBacktest({
      symbol,
      candles,
      strategy,
      initialCapital: capital,
      risk: config.risk,
    });

    const m = result.metrics;
    console.log(`\n=== BACKTEST SONUCU: ${symbol} (${strategy.name}) ===`);
    console.log(`Veri Kaynağı      : ${source} (${result.candlesCount} bar)`);
    console.log(`Tarih Aralığı     : ${result.startDate.slice(0, 10)} -> ${result.endDate.slice(0, 10)}`);
    console.log(`Başlangıç Sermaye : ${formatMoney(m.initialCapital)}`);
    console.log(`Bitiş Sermaye     : ${formatMoney(m.finalEquity)}`);
    console.log(`Toplam Getiri     : %${m.totalReturnPct}`);
    console.log(`Yıllıklandırılmış : %${m.cagrPct}`);
    console.log(`Maks. Drawdown    : %${m.maxDrawdownPct}`);
    console.log(`Sharpe Oranı      : ${m.sharpeRatio}`);
    console.log(`İşlem Sayısı      : ${m.totalTrades} (Kazanan: ${m.winningTrades}, Kaybeden: ${m.losingTrades})`);
    console.log(`Kazanma Oranı     : %${m.winRatePct}`);
    console.log(`Profit Factor     : ${m.profitFactor}`);
    console.log(`Toplam Komisyon   : ${formatMoney(m.totalCommission)}`);
    if (result.haltedByDrawdown) {
      console.log('UYARI: Maksimum drawdown limiti nedeniyle devre kesici tetiklendi.');
    }

    const recentTrades = result.trades.slice(-6);
    if (recentTrades.length > 0) {
      console.log('\nSon İşlemler:');
      for (const t of recentTrades) {
        const pnlText = t.pnl !== undefined ? ` | PnL: ${formatMoney(t.pnl)} (%${t.pnlPct})` : '';
        console.log(
          `  [${t.timestamp.slice(0, 10)}] ${t.side.padEnd(4)} ${t.quantity} lot @ ${t.price.toFixed(2)} TL${pnlText} (${t.reason})`,
        );
      }
    }
    return;
  }

  if (command === 'signal') {
    const strategy = createStrategy(strategyName);
    console.log(`\n=== GÜNCEL SİNYALLER (${strategy.name}) ===`);
    for (let i = 0; i < symbols.length; i++) {
      const symbol = symbols[i];
      const { candles, source } = await resolveCandles(
        symbol,
        { csv: values.csv, offline: values.offline, range, interval },
        i,
      );
      const last = candles[candles.length - 1];
      const sig = strategy.evaluate({ symbol, candles, index: candles.length - 1 });
      console.log(
        `${symbol.padEnd(6)} | ${sig.action.padEnd(4)} | Kapanış: ${last.close.toFixed(2)} TL | Güven: ${(sig.confidence * 100).toFixed(0)}% | ${sig.reason} [${source}]`,
      );
    }
    return;
  }

  if (command === 'paper') {
    const strategy = createStrategy(strategyName);
    const portfolioFile = values.portfolio ?? config.portfolioFile;
    const broker = new PaperBroker(portfolioFile, capital);
    await broker.load();

    const runStep = async (): Promise<void> => {
      if (!values['ignore-market-hours'] && !values.offline && !isBistMarketOpen()) {
        console.log(
          `[${new Date().toISOString()}] BIST seansı kapalı (10:00-18:00 TRT). Test için --ignore-market-hours veya --offline kullanabilirsiniz.`,
        );
        return;
      }

      const candlesBySymbol: Record<string, Candle[]> = {};
      for (let i = 0; i < symbols.length; i++) {
        const sym = symbols[i];
        const { candles } = await resolveCandles(
          sym,
          { csv: values.csv, offline: values.offline, range, interval },
          i,
        );
        candlesBySymbol[sym] = candles;
      }

      const report = broker.step(candlesBySymbol, strategy, config.risk);
      await broker.save();

      console.log(
        `\n[${report.timestamp}] Portföy Özeti | Toplam Değer: ${formatMoney(report.equity)} | Nakit: ${formatMoney(report.cash)} | DD: %${report.drawdownPct}`,
      );
      for (const s of report.signals) {
        console.log(`  ${s.symbol.padEnd(6)} -> ${s.action.padEnd(4)} @ ${s.price.toFixed(2)} TL (${s.reason})`);
      }
      for (const t of report.executedTrades) {
        const pnlText = t.pnl !== undefined ? ` | PnL: ${formatMoney(t.pnl)}` : '';
        console.log(`  [EMİR GERÇEKLEŞTİ] ${t.side} ${t.quantity} ${t.symbol} @ ${t.price.toFixed(2)} TL${pnlText}`);
      }
    };

    await runStep();
    if (!values.once) {
      console.log(`Paper trading döngüsü aktif (${config.pollIntervalSec}s aralık). Durdurmak için Ctrl+C.`);
      setInterval(() => {
        runStep().catch((err) => console.error('Paper step hatası:', err));
      }, config.pollIntervalSec * 1000);
    }
    return;
  }

  throw new Error(`Bilinmeyen komut: "${command}". Yardım için --help kullanın.`);
}

runCli().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Hata: ${message}`);
  process.exitCode = 1;
});
