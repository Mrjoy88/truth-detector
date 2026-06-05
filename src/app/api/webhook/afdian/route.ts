import { NextRequest, NextResponse } from 'next/server';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';

// ============================================================
// 爱发电 Webhook 接收端
// 审核通过后在爱发电后台设置 Webhook URL:
// https://你的域名/api/webhook/afdian
// ============================================================

const ORDERS_FILE = join(process.cwd(), 'data', 'orders.json');

function getOrders(): any[] {
  if (!existsSync(ORDERS_FILE)) return [];
  return JSON.parse(readFileSync(ORDERS_FILE, 'utf-8'));
}

function saveOrder(order: any) {
  const dir = join(process.cwd(), 'data');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const orders = getOrders();
  orders.push({ ...order, receivedAt: new Date().toISOString() });
  writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2), 'utf-8');
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // 爱发电 Webhook 格式：{ user_id, plan_id, trade_no, amount, ... }
    const order = {
      tradeNo: body.trade_no || body.out_trade_no || '',
      userId: body.user_id || '',
      amount: body.total_amount || body.amount || '',
      planId: body.plan_id || '',
      planTitle: body.plan_title || '',
      remark: body.remark || '',
    };

    if (order.tradeNo) {
      saveOrder(order);
      console.log('✅ 新订单:', JSON.stringify(order));
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Webhook error:', error);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}

// GET — 查看订单列表（供后台使用）
export async function GET() {
  return NextResponse.json(getOrders());
}
