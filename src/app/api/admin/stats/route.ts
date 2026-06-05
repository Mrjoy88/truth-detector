import { NextResponse } from 'next/server';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';

const STATS_FILE = join(process.cwd(), 'data', 'stats.json');

function getStats() {
  if (!existsSync(STATS_FILE)) return { totalDetections: 0, lastDetection: '', byType: { text: 0, url: 0, image: 0 } };
  return JSON.parse(readFileSync(STATS_FILE, 'utf-8'));
}

export async function GET() {
  return NextResponse.json(getStats());
}

// Called by detect route to increment counter
export function incrementStats(type: string) {
  const stats = getStats();
  stats.totalDetections = (stats.totalDetections || 0) + 1;
  stats.lastDetection = new Date().toISOString();
  if (!stats.byType) stats.byType = { text: 0, url: 0, image: 0 };
  if (stats.byType[type] !== undefined) stats.byType[type]++;
  else stats.byType.text++;
  const dir = join(process.cwd(), 'data');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(STATS_FILE, JSON.stringify(stats, null, 2), 'utf-8');
}
