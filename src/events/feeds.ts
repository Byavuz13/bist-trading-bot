import type { EventSourceType, MarketEventItem } from '../types.ts';

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = regex.exec(block);
  return match ? decodeXmlEntities(match[1]) : '';
}

function extractAtomLink(block: string): string {
  const hrefMatch = /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/i.exec(block);
  if (hrefMatch) return hrefMatch[1];
  return extractTag(block, 'link');
}

/**
 * Lightweight zero-dependency parser for RSS (<item>) and Atom (<entry>) XML feeds.
 */
export function parseFeedXml(
  xml: string,
  source: EventSourceType,
  sourceName: string,
  limit = 15,
): MarketEventItem[] {
  const items: MarketEventItem[] = [];
  const isAtom = /<entry[\s>]/i.test(xml);
  const blockRegex = isAtom
    ? /<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi
    : /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi;

  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(xml)) !== null && items.length < limit) {
    const block = match[1];
    const title = extractTag(block, 'title');
    if (!title) continue;

    const summary =
      extractTag(block, 'summary') ||
      extractTag(block, 'description') ||
      extractTag(block, 'content');

    const publishedRaw =
      extractTag(block, 'published') ||
      extractTag(block, 'updated') ||
      extractTag(block, 'pubDate');

    const parsedDate = publishedRaw ? new Date(publishedRaw) : new Date();
    const publishedAt = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    const url = extractAtomLink(block) || undefined;
    const id = extractTag(block, 'id') || extractTag(block, 'guid') || url || `${source}-${items.length + 1}`;

    items.push({
      id,
      source,
      sourceName,
      title,
      summary,
      publishedAt,
      url,
    });
  }

  return items;
}

export async function fetchArxivPapers(
  options: { query?: string; maxResults?: number; fetchImpl?: typeof fetch } = {},
): Promise<MarketEventItem[]> {
  const query = options.query ?? 'cat:cs.CR+OR+cat:quant-ph+OR+cat:cs.AI';
  const maxResults = options.maxResults ?? 12;
  const fetchFn = options.fetchImpl ?? fetch;

  const url = `https://export.arxiv.org/api/query?search_query=${query}&sortBy=submittedDate&sortOrder=descending&max_results=${maxResults}`;
  const res = await fetchFn(url, {
    headers: { 'User-Agent': 'bist-trading-bot/1.0 (event-radar)' },
  });
  if (!res.ok) {
    throw new Error(`arXiv HTTP ${res.status}: ${res.statusText}`);
  }
  const xml = await res.text();
  return parseFeedXml(xml, 'ARXIV', 'arXiv (cs.CR / quant-ph / cs.AI)', maxResults);
}

interface CisaKevResponse {
  vulnerabilities?: Array<{
    cveID?: string;
    vendorProject?: string;
    product?: string;
    vulnerabilityName?: string;
    dateAdded?: string;
    shortDescription?: string;
  }>;
}

export async function fetchCisaAdvisories(
  options: { maxResults?: number; fetchImpl?: typeof fetch } = {},
): Promise<MarketEventItem[]> {
  const maxResults = options.maxResults ?? 10;
  const fetchFn = options.fetchImpl ?? fetch;

  const url = 'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json';
  const res = await fetchFn(url, {
    headers: {
      'User-Agent': 'bist-trading-bot/1.0 (event-radar)',
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`CISA KEV HTTP ${res.status}: ${res.statusText}`);
  }

  const data = (await res.json()) as CisaKevResponse;
  const list = data.vulnerabilities ?? [];
  return list.slice(0, maxResults).map((v) => ({
    id: v.cveID ?? `cisa-${Math.random()}`,
    source: 'CISA',
    sourceName: 'CISA Known Exploited Vulnerabilities',
    title: `${v.cveID ?? 'CVE'}: ${v.vendorProject ?? ''} ${v.product ?? ''} - ${v.vulnerabilityName ?? ''}`.trim(),
    summary: v.shortDescription ?? '',
    publishedAt: v.dateAdded ? new Date(v.dateAdded).toISOString() : new Date().toISOString(),
    url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',
  }));
}

export async function fetchCustomRssFeed(
  feedUrl: string,
  sourceName = 'Custom RSS',
  maxResults = 10,
  fetchImpl: typeof fetch = fetch,
): Promise<MarketEventItem[]> {
  const res = await fetchImpl(feedUrl, {
    headers: { 'User-Agent': 'bist-trading-bot/1.0 (event-radar)' },
  });
  if (!res.ok) {
    throw new Error(`RSS HTTP ${res.status} for ${feedUrl}`);
  }
  const xml = await res.text();
  return parseFeedXml(xml, 'RSS', sourceName, maxResults);
}

export function getOfflineDemoEvents(): MarketEventItem[] {
  return [
    {
      id: 'demo-arxiv-pqc-1',
      source: 'DEMO',
      sourceName: 'arXiv cs.CR (Demo)',
      title:
        'AI-Assisted Cryptanalysis of Structured Lattice Cryptography and Implications for Elliptic-Curve Wallets',
      summary:
        'New mathematical proofs accelerate theoretical lattice attacks and raise urgency for post-quantum cryptography migration across blockchain ECDSA and enterprise security.',
      publishedAt: '2026-12-03T12:00:00.000Z',
      url: 'https://arxiv.org/abs/2612.00001',
    },
    {
      id: 'demo-cisa-advisory-2',
      source: 'DEMO',
      sourceName: 'CISA Emergency Directive (Demo)',
      title:
        'Joint Advisory: Immediate Enterprise Transition to Post-Quantum Cryptography Standards and Zero-Day Mitigation',
      summary:
        'Federal agencies and cloud providers urge rapid deployment of quantum-safe encryption and zero-trust cybersecurity upgrades.',
      publishedAt: '2026-12-04T15:30:00.000Z',
      url: 'https://www.cisa.gov/',
    },
    {
      id: 'demo-bist-defense-3',
      source: 'DEMO',
      sourceName: 'BIST Teknoloji & Savunma Bülteni (Demo)',
      title: 'Savunma sanayi ve siber güvenlik ihracatında yeni sözleşme ve ihale artışı',
      summary:
        'Yerli savunma ve yapay zeka tabanlı siber güvenlik çözümlerinde yeni sipariş ve AR-GE yatırımları açıklandı.',
      publishedAt: '2026-12-05T09:00:00.000Z',
    },
  ];
}
