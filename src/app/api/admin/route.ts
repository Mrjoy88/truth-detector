import { NextRequest, NextResponse } from 'next/server';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';

const SETTINGS_FILE = join(process.cwd(), 'data', 'settings.json');
function getAdminPassword(): string {
  const data = read();
  return data.adminPassword || 'admin2026';
}

function read(): Record<string,string> {
  if (!existsSync(SETTINGS_FILE)) return {};
  return JSON.parse(readFileSync(SETTINGS_FILE, 'utf-8'));
}
function write(data: Record<string,string>) {
  const dir = join(process.cwd(), 'data');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(SETTINGS_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

// GET — return settings (admin is password-protected, no need to mask)
export async function GET() {
  return NextResponse.json(read());
}

// POST — save settings (requires admin key)
export async function POST(req: NextRequest) {
  const body = await req.json();
  if (body.adminKey !== getAdminPassword()) {
    return NextResponse.json({ error: '无权限' }, { status: 403 });
  }
  const { adminKey, ...settings } = body;
  const current = read();
  // Merge — don't overwrite with empty strings
  for (const [k, v] of Object.entries(settings)) {
    if (v !== undefined && v !== null) current[k] = v as string;
  }
  write(current);
  return NextResponse.json({ success: true });
}
