import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { simpanPembelian, listPembelian } from '@/lib/repo';
import { parseText } from '@/lib/parser';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/pembelian -> riwayat terbaru
export async function GET() {
  return NextResponse.json(listPembelian(getDb()));
}

// POST /api/pembelian
// body: { tanggal, supplier, tokoKode, koreksiText, nota: { engine, confidence, ocrText } }
// Server mem-parse ulang teks koreksi (tidak percaya hasil parse dari browser).
export async function POST(req) {
  try {
    const body = await req.json();
    const items = parseText(body.koreksiText);
    const rec = simpanPembelian(getDb(), {
      tanggal: body.tanggal,
      supplier: body.supplier,
      tokoKode: body.tokoKode,
      items,
      nota: { ...(body.nota ?? {}), koreksiText: body.koreksiText ?? '' },
    });
    return NextResponse.json(rec, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
