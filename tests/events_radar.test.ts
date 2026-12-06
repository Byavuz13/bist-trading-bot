import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateSyntheticCandles } from '../src/data/synthetic.ts';
import { analyzeMarketEvent } from '../src/events/analyzer.ts';
import { detectAssetAnomaly, detectSectorRotations } from '../src/events/anomaly.ts';
import { parseFeedXml } from '../src/events/feeds.ts';
import { dispatchRadarAlerts, formatRadarAlertText } from '../src/events/notifier.ts';
import { runEventRadar } from '../src/events/radar.ts';

describe('Event-Driven News/Paper & Anomaly Radar', () => {
  it('parses Atom XML entries from arXiv-like feeds', () => {
    const xml = `
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <id>http://arxiv.org/abs/2612.12345</id>
          <published>2026-12-03T12:00:00Z</published>
          <title>Lattice Cryptanalysis with Neural Solvers</title>
          <summary>Theoretical attack on lattice cryptography standards.</summary>
          <link href="http://arxiv.org/abs/2612.12345" rel="alternate" type="text/html"/>
        </entry>
      </feed>
    `;
    const items = parseFeedXml(xml, 'ARXIV', 'arXiv Test');
    assert.equal(items.length, 1);
    assert.equal(items[0].title, 'Lattice Cryptanalysis with Neural Solvers');
    assert.equal(items[0].url, 'http://arxiv.org/abs/2612.12345');
  });

  it('scores post-quantum cryptography paper as bearish for crypto and bullish for cybersecurity/quantum', () => {
    const alert = analyzeMarketEvent({
      id: 'ev-1',
      source: 'ARXIV',
      sourceName: 'arXiv cs.CR',
      title: 'New Lattice Cryptanalysis Challenges Post-Quantum Cryptography and ECDSA',
      summary: 'Accelerates quantum-safe migration urgency.',
      publishedAt: '2026-12-03T12:00:00Z',
    });

    assert.ok(alert);
    assert.ok(alert.urgency === 'HIGH' || alert.urgency === 'CRITICAL');
    const crypto = alert.impacts.find((i) => i.sector.includes('Kripto'));
    const cyber = alert.impacts.find((i) => i.sector.includes('Siber Güvenlik'));
    const quantum = alert.impacts.find((i) => i.sector.includes('Kuantum'));
    assert.equal(crypto?.direction, 'BEARISH');
    assert.equal(cyber?.direction, 'BULLISH');
    assert.equal(quantum?.direction, 'BULLISH');
  });

  it('detects volume/return anomalies and cross-sector rotation', () => {
    const btcCandles = generateSyntheticCandles({ bars: 30, startPrice: 90000, seed: 1 });
    btcCandles[29] = {
      ...btcCandles[29],
      close: Number((btcCandles[28].close * 0.86).toFixed(2)),
      volume: btcCandles[28].volume * 3,
    };

    const netCandles = generateSyntheticCandles({ bars: 30, startPrice: 100, seed: 2 });
    netCandles[29] = {
      ...netCandles[29],
      close: Number((netCandles[28].close * 1.18).toFixed(2)),
      volume: netCandles[28].volume * 3,
    };

    const btcAnomaly = detectAssetAnomaly('BTC-USD', 'Kripto', btcCandles);
    const netAnomaly = detectAssetAnomaly('NET', 'Siber Güvenlik', netCandles);

    assert.ok(btcAnomaly && netAnomaly);
    assert.equal(btcAnomaly.severity, 'EXTREME');
    assert.equal(btcAnomaly.direction, 'DROP');
    assert.equal(netAnomaly.severity, 'EXTREME');
    assert.equal(netAnomaly.direction, 'SPIKE_UP');

    const rotations = detectSectorRotations([btcAnomaly, netAnomaly]);
    assert.equal(rotations.length, 1);
    assert.equal(rotations[0].fromSector, 'Kripto');
    assert.equal(rotations[0].toSector, 'Siber Güvenlik');
  });

  it('runs full offline radar and formats/dispatches webhook payload', async () => {
    const report = await runEventRadar({ offline: true, watchlist: 'all' });
    assert.equal(report.mode, 'OFFLINE');
    assert.ok(report.eventsScanned >= 3);
    assert.ok(report.alerts.length >= 2);
    assert.ok(report.rotations.length >= 1);

    const text = formatRadarAlertText(report);
    assert.ok(text.includes('Olay Radarı'));

    let calledUrl = '';
    const mockFetch: typeof fetch = async (input) => {
      calledUrl = String(input);
      return new Response('{}', { status: 200 });
    };

    const res = await dispatchRadarAlerts(report, {
      telegramBotToken: 'dummy-token',
      telegramChatId: '12345',
      webhookUrl: 'https://example.com/hook',
      fetchImpl: mockFetch,
    });
    assert.equal(res.sentTelegram, true);
    assert.equal(res.sentWebhook, true);
    assert.equal(calledUrl, 'https://example.com/hook');
  });
});
