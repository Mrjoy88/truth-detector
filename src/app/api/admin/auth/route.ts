import { NextRequest, NextResponse } from 'next/server';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

// Admin password stored server-side in settings.json — never exposed to client
function getAdminPassword(): string {
  const f = join(process.cwd(), 'data', 'settings.json');
  if (!existsSync(f)) return 'admin2026';
  const s = JSON.parse(readFileSync(f, 'utf-8'));
  return s.adminPassword || 'admin2026';
}

export async function POST(req: NextRequest) {
  const { password } = await req.json();
  if (password === getAdminPassword()) {
    return NextResponse.json({ success: true });
  }
  return NextResponse.json({ success: false }, { status: 401 });
}
