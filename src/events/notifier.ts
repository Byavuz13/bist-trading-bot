import type { RadarReport } from '../types.ts';

export function formatRadarAlertText(report: RadarReport): string {
  const lines: string[] = [];
  lines.push(`🚨 BIST & Global Olay Radarı (${report.mode}) - ${report.generatedAt.slice(0, 16)}`);

  if (report.alerts.length > 0) {
    lines.push(`\n📰 Kritik Haber / Makale Etkileri (${report.alerts.length}):`);
    for (const a of report.alerts.slice(0, 3)) {
      lines.push(`• [${a.urgency}] ${a.event.title}`);
      const impactSummary = a.impacts
        .map((i) => `${i.sector}: ${i.direction} (${i.symbols.join(', ')})`)
        .join(' | ');
      lines.push(`  Etki: ${impactSummary}`);
    }
  }

  const significantAnomalies = report.anomalies.filter((a) => a.severity !== 'NORMAL');
  if (significantAnomalies.length > 0) {
    lines.push(`\n📊 Anormal Fiyat / Hacim Hareketleri:`);
    for (const m of significantAnomalies.slice(0, 5)) {
      const sign = m.dailyReturnPct >= 0 ? '+' : '';
      lines.push(
        `• ${m.symbol} (${m.sector}): ${sign}%${m.dailyReturnPct} | Z=${m.returnZScore} | Hacim=${m.volumeRatio}x [${m.severity}]`,
      );
    }
  }

  if (report.rotations.length > 0) {
    lines.push(`\n🔄 Tespit Edilen Sektör Rotasyonu:`);
    for (const r of report.rotations) {
      lines.push(`• ${r.description}`);
    }
  }

  return lines.join('\n');
}

export async function dispatchRadarAlerts(
  report: RadarReport,
  options: {
    telegramBotToken?: string;
    telegramChatId?: string;
    webhookUrl?: string;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<{ sentTelegram: boolean; sentWebhook: boolean }> {
  const fetchFn = options.fetchImpl ?? fetch;
  const text = formatRadarAlertText(report);
  let sentTelegram = false;
  let sentWebhook = false;

  if (options.telegramBotToken && options.telegramChatId) {
    const tgUrl = `https://api.telegram.org/bot${options.telegramBotToken}/sendMessage`;
    const res = await fetchFn(tgUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: options.telegramChatId,
        text,
        disable_web_page_preview: true,
      }),
    });
    if (!res.ok) {
      throw new Error(`Telegram webhook HTTP ${res.status}`);
    }
    sentTelegram = true;
  }

  if (options.webhookUrl) {
    const res = await fetchFn(options.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: text,
        report,
      }),
    });
    if (!res.ok) {
      throw new Error(`Alert webhook HTTP ${res.status}`);
    }
    sentWebhook = true;
  }

  return { sentTelegram, sentWebhook };
}
