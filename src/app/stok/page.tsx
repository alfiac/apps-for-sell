'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { PageLayout } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { FormDialog } from '@/components/form-dialog';
import { Field, Input } from '@/components/ui/input';
import { buildBatalPayload, buildBatasPayload, detailProduk } from '@/legacy/core.js';
import { api } from '@/lib/api';
import { idBaru, useStok, type Pembelian, type Produk } from '@/lib/use-stok';
import { rupiah } from '@/lib/utils';

type Baris = { id: number; nama: string; A: number; B: number; produk: Produk };

export default function Stok() {
  const stok = useStok();
  const qc = useQueryClient();
  const [batal, setBatal] = useState<Pembelian | null>(null);
  const [detail, setDetail] = useState<Produk | null>(null);
  const segarkan = () => qc.invalidateQueries({ queryKey: ['state'] });

  const kirimBatal = useMutation({
    mutationFn: (alasan: string) => api('operasional/pembelian/batal', { method: 'POST', body: JSON.stringify(buildBatalPayload({ clientId: idBaru(), pembelianId: batal!.id, alasan })) }),
    onSuccess: () => { toast.success('Pembelian dibatalkan, stok dikembalikan.'); segarkan(); },
  });

  const db = stok.data;
  const baris: Baris[] = db
    ? Object.values(db.produk).filter((p) => p.aktif).map((p) => ({ id: p.id, nama: p.nama, A: db.stok[p.id]?.A ?? 0, B: db.stok[p.id]?.B ?? 0, produk: p }))
      .sort((a, b) => a.nama.localeCompare(b.nama))
    : [];
  const riwayat = db ? [...db.pembelian].reverse() : [];
  const info = detail && db ? detailProduk(db.pembelian, detail) : null;
  const batas = detail && db ? db.batas[detail.id] : null;

  return (
    <PageLayout title="Stok & riwayat">
      {stok.isError ? <Card><p className="text-sm text-[var(--danger)]">{(stok.error as Error).message}</p></Card> : null}
      <Card title="Stok per toko (ketuk untuk detail)">
        <DataTable<Baris>
          kolom={[{ key: 'nama', label: 'Barang' }, { key: 'A', label: 'Toko A', angka: true }, { key: 'B', label: 'Toko B', angka: true }]}
          rows={baris}
          rowKey={(r) => r.id}
          onRowClick={(r) => setDetail(r.produk)}
          kosong={stok.isLoading ? 'Memuat…' : 'Belum ada barang.'}
        />
      </Card>
      <Card title="Riwayat pembelian">
        <DataTable<Pembelian & Record<string, unknown>>
          kolom={[
            { key: 'tanggal', label: 'Tanggal' },
            { key: 'supplier', label: 'Supplier' },
            { key: 'tokoSimpan', label: 'Toko' },
            { key: 'total', label: 'Total', angka: true, render: (r) => rupiah(r.total) },
            { key: 'aksi', label: '', render: (r) => <Button size="sm" variant="outline" onClick={() => setBatal(r)}>Batalkan</Button> },
          ]}
          rows={riwayat as (Pembelian & Record<string, unknown>)[]}
          rowKey={(r) => r.id}
        />
      </Card>

      <ConfirmDialog
        open={Boolean(batal)}
        onOpenChange={(v) => !v && setBatal(null)}
        title="Batalkan pembelian?"
        description={batal ? `Nota ${batal.tanggal} ${batal.supplier || ''} (${rupiah(batal.total)}). Stok di Toko ${batal.tokoSimpan} dikembalikan.` : ''}
        confirmLabel="Batalkan pembelian"
        alasan
        onConfirm={async (a) => { await kirimBatal.mutateAsync(a); }}
      />

      <FormDialog
        open={Boolean(detail)}
        onOpenChange={(v) => !v && setDetail(null)}
        title={detail?.nama ?? ''}
        description={info ? `${info.jumlahBeli}× beli · terakhir ${info.hargaTerakhir != null ? rupiah(info.hargaTerakhir) : '-'} · rata-rata ${info.hargaRata != null ? rupiah(info.hargaRata) : '-'}` : ''}
        submitLabel="Simpan batas"
        onSubmit={async (fd) => {
          await api('operasional/batas', { method: 'POST', body: JSON.stringify(buildBatasPayload({ clientId: idBaru(), nama: detail!.nama, minA: fd.get('minA'), minB: fd.get('minB') })) });
          toast.success('Batas minimum disimpan.');
          segarkan();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="Minimum Toko A"><Input name="minA" type="number" min={0} defaultValue={batas?.A ?? ''} /></Field>
          <Field label="Minimum Toko B"><Input name="minB" type="number" min={0} defaultValue={batas?.B ?? ''} /></Field>
        </div>
        {info?.riwayat.length ? (
          <DataTable
            kolom={[{ key: 'tanggal', label: 'Tanggal' }, { key: 'toko', label: 'Toko' }, { key: 'qty', label: 'Qty', angka: true }, { key: 'harga', label: 'Harga', angka: true, render: (r) => rupiah(Number(r.harga)) }]}
            rows={info.riwayat.slice(0, 10)}
          />
        ) : null}
      </FormDialog>
    </PageLayout>
  );
}
