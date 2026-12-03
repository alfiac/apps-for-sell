import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { cekProduk } from '@/lib/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST /api/produk  body: { nama: ["Indomie", "Gula"] }
// -> tandai mana produk lama (sudah ada di master) dan mana yang baru.
export async function POST(req) {
  try {
    const { nama } = await req.json();
    if (!Array.isArray(nama)) throw new Error('nama harus array');
    return NextResponse.json(cekProduk(getDb(), nama.slice(0, 500)));
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
