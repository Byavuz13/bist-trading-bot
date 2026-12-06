import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Candle } from '../types.ts';

export async function loadCandlesFromCsv(filePath: string): Promise<Candle[]> {
  const raw = await readFile(filePath, 'utf8');
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error(`CSV file has no data rows: ${filePath}`);
  }

  const header = lines[0].toLowerCase().split(',').map((h) => h.trim());
  const idx = {
    timestamp: header.findIndex((h) => h === 'timestamp' || h === 'date' || h === 'datetime'),
    open: header.indexOf('open'),
    high: header.indexOf('high'),
    low: header.indexOf('low'),
    close: header.indexOf('close'),
    volume: header.indexOf('volume'),
  };

  if (idx.timestamp < 0 || idx.open < 0 || idx.high < 0 || idx.low < 0 || idx.close < 0) {
    throw new Error(
      `CSV header must contain timestamp/date, open, high, low, close columns in ${filePath}`,
    );
  }

  const candles: Candle[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    if (cols.length < 5) continue;

    const timestamp = new Date(cols[idx.timestamp]).toISOString();
    const open = Number(cols[idx.open]);
    const high = Number(cols[idx.high]);
    const low = Number(cols[idx.low]);
    const close = Number(cols[idx.close]);
    const volume = idx.volume >= 0 ? Number(cols[idx.volume]) : 0;

    if ([open, high, low, close].some((n) => !Number.isFinite(n) || n <= 0)) {
      continue;
    }

    candles.push({
      timestamp,
      open,
      high,
      low,
      close,
      volume: Number.isFinite(volume) && volume >= 0 ? volume : 0,
    });
  }

  return candles.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

export async function saveCandlesToCsv(filePath: string, candles: readonly Candle[]): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  const header = 'timestamp,open,high,low,close,volume';
  const rows = candles.map(
    (c) => `${c.timestamp},${c.open},${c.high},${c.low},${c.close},${c.volume}`,
  );
  await writeFile(filePath, [header, ...rows].join('\n') + '\n', 'utf8');
}
