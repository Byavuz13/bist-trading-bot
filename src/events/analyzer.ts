import type { AlertUrgency, AnalyzedEvent, MarketEventItem, SectorImpact } from '../types.ts';

interface ThemeRule {
  id: string;
  label: string;
  keywords: Array<{ term: string; weight: number }>;
  impacts: Array<{
    sector: string;
    direction: 'BULLISH' | 'BEARISH' | 'MIXED';
    baseScore: number;
    symbols: string[];
  }>;
  explanation: string;
}

const THEME_RULES: ThemeRule[] = [
  {
    id: 'post-quantum-crypto',
    label: 'Kuantum & Kriptografi Kırılganlığı',
    keywords: [
      { term: 'post-quantum', weight: 0.35 },
      { term: 'lattice', weight: 0.3 },
      { term: 'cryptanalysis', weight: 0.3 },
      { term: 'elliptic-curve', weight: 0.25 },
      { term: 'elliptic curve', weight: 0.25 },
      { term: 'ecdsa', weight: 0.3 },
      { term: 'quantum-safe', weight: 0.25 },
      { term: 'shor', weight: 0.25 },
      { term: 'cryptography', weight: 0.15 },
      { term: 'kuantum', weight: 0.3 },
      { term: 'kriptografi', weight: 0.25 },
    ],
    impacts: [
      {
        sector: 'Siber Güvenlik (ABD/Global)',
        direction: 'BULLISH',
        baseScore: 0.85,
        symbols: ['NET', 'CRWD', 'PANW', 'FTNT'],
      },
      {
        sector: 'Kuantum Bilişim',
        direction: 'BULLISH',
        baseScore: 0.8,
        symbols: ['IONQ', 'RGTI', 'QBTS'],
      },
      {
        sector: 'Kripto & Blokzincir',
        direction: 'BEARISH',
        baseScore: -0.78,
        symbols: ['BTC-USD', 'ETH-USD', 'COIN'],
      },
    ],
    explanation:
      'Kriptografi veya kuantum güvenliği gelişmesi: blokzincir/kripto varlıklarda satış baskısı, siber güvenlik ve kuantum hisselerinde talep artışı potansiyeli.',
  },
  {
    id: 'cyber-threat',
    label: 'Siber Güvenlik Açığı & Acil Uyarı',
    keywords: [
      { term: 'zero-day', weight: 0.35 },
      { term: 'zero-trust', weight: 0.2 },
      { term: 'ransomware', weight: 0.3 },
      { term: 'critical vulnerability', weight: 0.3 },
      { term: 'exploited', weight: 0.25 },
      { term: 'cve-', weight: 0.25 },
      { term: 'cisa', weight: 0.25 },
      { term: 'breach', weight: 0.25 },
      { term: 'cybersecurity', weight: 0.2 },
      { term: 'siber güvenlik', weight: 0.3 },
    ],
    impacts: [
      {
        sector: 'Siber Güvenlik (ABD/Global)',
        direction: 'BULLISH',
        baseScore: 0.72,
        symbols: ['CRWD', 'NET', 'PANW', 'ZS'],
      },
      {
        sector: 'BIST Teknoloji & Savunma',
        direction: 'BULLISH',
        baseScore: 0.45,
        symbols: ['ASELS.IS', 'MIATK.IS'],
      },
    ],
    explanation:
      'Kritik güvenlik zafiyeti / acil uyarı: kurumsal siber güvenlik harcamalarını ve güvenlik şirketlerine ilgiyi artırabilir.',
  },
  {
    id: 'bist-defense-tech',
    label: 'BIST Savunma & Teknoloji Katalizörü',
    keywords: [
      { term: 'savunma sanayi', weight: 0.35 },
      { term: 'aselsan', weight: 0.35 },
      { term: 'sözleşme', weight: 0.25 },
      { term: 'ihale', weight: 0.25 },
      { term: 'sipariş', weight: 0.25 },
      { term: 'ihracat', weight: 0.2 },
      { term: 'yapay zeka', weight: 0.2 },
      { term: 'ar-ge', weight: 0.2 },
    ],
    impacts: [
      {
        sector: 'BIST Teknoloji & Savunma',
        direction: 'BULLISH',
        baseScore: 0.78,
        symbols: ['ASELS.IS', 'SDTTR.IS', 'ALTNY.IS', 'MIATK.IS'],
      },
    ],
    explanation:
      'Yerli savunma/teknoloji kontrat veya ihracat haberi: BIST savunma ve teknoloji hisseleri için pozitif katalizör.',
  },
  {
    id: 'macro-policy',
    label: 'Makroekonomi & Faiz Kararı',
    keywords: [
      { term: 'tcmb', weight: 0.35 },
      { term: 'faiz', weight: 0.3 },
      { term: 'enflasyon', weight: 0.25 },
      { term: 'fomc', weight: 0.3 },
      { term: 'rate cut', weight: 0.35 },
      { term: 'rate hike', weight: 0.35 },
      { term: 'federal reserve', weight: 0.25 },
    ],
    impacts: [
      {
        sector: 'BIST Bankacılık & Endeks',
        direction: 'MIXED',
        baseScore: 0.5,
        symbols: ['GARAN.IS', 'AKBNK.IS', 'XU100.IS'],
      },
    ],
    explanation:
      'Merkez bankası/enflasyon gelişmesi: faiz beklentileri üzerinden bankacılık ve genel endeks volatilitesini etkileyebilir.',
  },
];

function scoreToUrgency(intensity: number): AlertUrgency {
  if (intensity >= 0.75) return 'CRITICAL';
  if (intensity >= 0.5) return 'HIGH';
  if (intensity >= 0.3) return 'MEDIUM';
  return 'LOW';
}

export function analyzeMarketEvent(event: MarketEventItem): AnalyzedEvent | null {
  const haystack = `${event.title} ${event.summary}`.toLowerCase();
  const matchedThemes: string[] = [];
  const sectorMap = new Map<string, SectorImpact>();
  const explanations: string[] = [];
  let maxIntensity = 0;

  for (const rule of THEME_RULES) {
    let keywordScore = 0;
    let hits = 0;
    for (const kw of rule.keywords) {
      if (haystack.includes(kw.term)) {
        keywordScore += kw.weight;
        hits++;
      }
    }

    if (hits === 0 || keywordScore < 0.25) continue;

    const intensity = Math.min(1, keywordScore);
    if (intensity > maxIntensity) maxIntensity = intensity;
    matchedThemes.push(rule.label);
    explanations.push(rule.explanation);

    for (const imp of rule.impacts) {
      const scaledScore = Number((imp.baseScore * intensity).toFixed(2));
      const existing = sectorMap.get(imp.sector);
      if (!existing) {
        sectorMap.set(imp.sector, {
          sector: imp.sector,
          direction:
            rule.id === 'macro-policy'
              ? 'MIXED'
              : scaledScore >= 0
                ? 'BULLISH'
                : 'BEARISH',
          score: scaledScore,
          symbols: [...imp.symbols],
        });
      } else {
        const combined = Math.max(-1, Math.min(1, existing.score + scaledScore * 0.5));
        existing.score = Number(combined.toFixed(2));
        existing.direction =
          Math.abs(existing.score) < 0.15
            ? 'MIXED'
            : existing.score > 0
              ? 'BULLISH'
              : 'BEARISH';
        for (const sym of imp.symbols) {
          if (!existing.symbols.includes(sym)) existing.symbols.push(sym);
        }
      }
    }
  }

  if (matchedThemes.length === 0) return null;

  return {
    event,
    matchedThemes,
    urgency: scoreToUrgency(maxIntensity),
    overallImpactScore: Number(maxIntensity.toFixed(2)),
    impacts: Array.from(sectorMap.values()),
    explanation: explanations.join(' '),
  };
}

export function analyzeMarketEvents(events: readonly MarketEventItem[]): AnalyzedEvent[] {
  const analyzed: AnalyzedEvent[] = [];
  for (const ev of events) {
    const res = analyzeMarketEvent(ev);
    if (res) analyzed.push(res);
  }
  return analyzed.sort((a, b) => b.overallImpactScore - a.overallImpactScore);
}
