# BIST Trading Bot

Borsa İstanbul (BIST) hisseleri için geliştirilmiş; modüler teknik analiz stratejileri, geçmiş veri backtest motoru, kapsamlı risk yönetimi ve sanal portföy (**Paper Trading**) desteği sunan TypeScript / Node.js algoritmik alım-satım botu.

> **Yasal Uyarı:** Bu proje yalnızca eğitim, araştırma ve simülasyon amaçlıdır. Üretilen sinyaller ve backtest sonuçları **yatırım tavsiyesi değildir**; gerçek sermaye ile kullanılmadan önce kapsamlı test yapılmalıdır.

## Özellikler

- **BIST Veri Sağlayıcıları:**
  - Yahoo Finance (`.IS` uzantısı otomatik eklenir: `THYAO` -> `THYAO.IS`, `ASELS` -> `ASELS.IS`)
  - Yerel CSV okuma/yazma desteği (`fetch` komutu ile veri arşivleme)
  - İnternetsiz testler için deterministik sentetik BIST mum verisi üreticisi (`--offline`)
- **Modüler Stratejiler:**
  - `ema-crossover`: Hızlı/yavaş EMA kesişimi + RSI aşırı alım filtresi
  - `rsi-mean-reversion`: RSI aşırı satım/alım ortalamaya dönüş + SMA(50) trend filtresi
  - `macd-momentum`: MACD / Sinyal kesişimi + histogram momentum onayı
- **Risk Yönetimi & BIST Kuralları:**
  - Tam sayı lot hesaplama (BIST hisse adedi tam sayıdır)
  - Pozisyon başı maksimum sermaye oranı (`maxPositionPct`)
  - Sabit Stop-Loss, Take-Profit ve İz Süren Stop (**Trailing Stop**)
  - Portföy geneli Maksimum Drawdown devre kesicisi (`maxDrawdownPct`)
  - Gerçekçi komisyon (varsayılan binde 2 = `0.002`) ve kayma (slippage) modellemesi
  - BIST sürekli işlem seans saati kontrolü (`10:00 - 18:00 TRT`)
- **Backtest & Paper Trading:**
  - Toplam getiri, CAGR, Maksimum Drawdown, Sharpe Oranı, Kazanma Oranı ve Profit Factor metrikleri
  - JSON dosyasına kaydedilen kalıcı sanal portföy (`portfolio.json`)

## Gereksinimler

- **Node.js `>= 22.18.0`** (Node'un yerleşik TypeScript desteği sayesinde ek build adımı veya harici runtime bağımlılığı gerektirmez)

## Kurulum & Hızlı Başlangıç

```bash
git clone <repo-url>
cd bist-trading-bot
cp .env.example .env
```

### 1. Mevcut Stratejileri Listeleme

```bash
node src/cli.ts strategies
```

### 2. Backtest Çalıştırma

Canlı Yahoo Finance verisiyle (`THYAO.IS`):

```bash
npm run backtest -- --symbol THYAO --strategy ema-crossover --range 1y
```

İnternetsiz demo (sentetik veri ile):

```bash
npm run backtest -- --symbol THYAO --strategy macd-momentum --offline
```

### 3. Güncel AL / SAT / BEKLE Sinyalleri

```bash
npm run signal -- --symbols THYAO,ASELS,GARAN --strategy ema-crossover
```

### 4. Paper Trading (Sanal Portföy Simülasyonu)

Tek seferlik kontrol:

```bash
npm run paper -- --symbols THYAO,ASELS,GARAN --once --ignore-market-hours
```

Sürekli izleme döngüsü (varsayılan 60 saniyede bir):

```bash
npm run paper -- --symbols THYAO,ASELS,GARAN
```

### 5. BIST Verisini CSV Olarak İndirme

```bash
node src/cli.ts fetch --symbol THYAO --range 2y --out data/THYAO.csv
npm run backtest -- --symbol THYAO --csv data/THYAO.csv
```

### 6. Olay, Makale & Fiyat Anomali Radarı (`radar`)

arXiv (kriptografi/kuantum/AI makaleleri), CISA siber güvenlik duyuruları ve özel RSS akışlarını tarayarak tematik sektör etkilerini, anormal fiyat/hacim sıçramalarını ve sektörler arası rotasyonu yakalar:

```bash
# Canlı kaynaklarla (arXiv + CISA + Yahoo Finance)
npm run radar -- --watchlist all

# Çevrimdışı demo (post-kuantum kriptografi şok senaryosu)
npm run radar -- --offline

# Telegram veya Webhook bildirimiyle
npm run radar -- --watchlist all --notify
```

## Testler

```bash
npm test
```

## Proje Mimarisi

```text
src/
├── cli.ts                  # Komut satırı arayüzü (backtest, signal, paper, fetch, radar)
├── config.ts               # .env yapılandırması ve BIST seans saati kontrolü
├── types.ts                # Ortak tip tanımları
├── data/
│   ├── yahoo.ts            # Yahoo Finance (.IS ve global semboller) veri çekici
│   ├── csv.ts              # CSV veri okuyucu/yazıcı
│   └── synthetic.ts        # Çevrimdışı sentetik mum üreticisi
├── indicators/
│   └── technical.ts        # SMA, EMA, RSI, MACD, Bollinger Bands
├── strategies/
│   ├── base.ts             # Strateji kayıt defteri
│   ├── emaCrossover.ts     # EMA kesişim stratejisi
│   ├── rsiMeanReversion.ts # RSI ortalamaya dönüş stratejisi
│   └── macdMomentum.ts     # MACD momentum stratejisi
├── risk/
│   └── manager.ts          # Lot boyutlama, SL/TP, Trailing Stop, Max Drawdown
├── events/
│   ├── feeds.ts            # arXiv, CISA KEV ve RSS/Atom akış okuyucu
│   ├── analyzer.ts         # Tematik makale/haber etki ve aciliyet puanlayıcı
│   ├── anomaly.ts          # Hacim/getiri Z-Score ve sektör rotasyonu tespitçisi
│   ├── notifier.ts         # Telegram Bot & Discord/Webhook bildirim gönderici
│   └── radar.ts            # Olay + piyasa anomalisi birleşik radar motoru
└── engine/
    ├── backtester.ts       # Bar-bar backtest motoru ve performans metrikleri
    └── paperBroker.ts      # Kalıcı JSON sanal portföy motoru
```

## Yapılandırma (.env)

| Değişken | Varsayılan | Açıklama |
| :--- | :--- | :--- |
| `BIST_SYMBOLS` | `THYAO,ASELS,GARAN` | Takip edilecek BIST hisseleri |
| `BIST_STRATEGY` | `ema-crossover` | Varsayılan strateji |
| `BIST_INITIAL_CAPITAL` | `100000` | Başlangıç sermayesi (TRY) |
| `BIST_COMMISSION_RATE` | `0.002` | İşlem komisyonu oranı |
| `BIST_SLIPPAGE_RATE` | `0.0005` | Kayma oranı |
| `BIST_MAX_POSITION_PCT` | `0.25` | Tek hissede maks. portföy payı |
| `BIST_STOP_LOSS_PCT` | `0.05` | Stop-Loss yüzdesi |
| `BIST_TAKE_PROFIT_PCT` | `0.12` | Take-Profit yüzdesi |
| `BIST_TRAILING_STOP_PCT` | `0.04` | İz süren stop yüzdesi |
| `BIST_MAX_DRAWDOWN_PCT` | `0.20` | Devre kesici maks. düşüş |

## Lisans

[MIT](LICENSE)
