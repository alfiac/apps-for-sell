import { BarChart3, Boxes, Camera, ClipboardCheck, Database, HelpCircle, Home, Settings, Shuffle, Wallet, type LucideIcon } from 'lucide-react';

// SATU daftar menu untuk seluruh aplikasi: dipakai tombol menu mengambang dan beranda.
export type ItemMenu = { href: string; label: string; ket: string; icon: LucideIcon; bantuan?: string };
export const MENU: ItemMenu[] = [
  { href: '/', label: 'Beranda', ket: 'Ringkasan dan pintasan', icon: Home, bantuan: 'beranda' },
  { href: '/catat', label: 'Foto nota belanja', ket: 'Potret nota, teksnya dibaca otomatis', icon: Camera, bantuan: 'input' },
  { href: '/stok', label: 'Stok & riwayat', ket: 'Stok Toko A dan B, ubah catatan', icon: Boxes, bantuan: 'data' },
  { href: '/pindah', label: 'Pindah stok', ket: 'Pindahkan barang antar toko', icon: Shuffle },
  { href: '/opname', label: 'Sesuaikan stok', ket: 'Samakan stok dengan isi rak', icon: ClipboardCheck },
  { href: '/utang', label: 'Utang supplier', ket: 'Nota tempo dan jatuh temponya', icon: Wallet, bantuan: 'utang' },
  { href: '/laporan', label: 'Laporan pengeluaran', ket: 'Total belanja per bulan dan per toko', icon: BarChart3, bantuan: 'laporan' },
  { href: '/master', label: 'Master data', ket: 'Semua isi database, khusus pemilik', icon: Database, bantuan: 'master' },
  { href: '/bantuan', label: 'Bantuan', ket: 'Cara memakai setiap menu', icon: HelpCircle },
  { href: '/pengaturan', label: 'Pengaturan', ket: 'Token, mode, teks, tema', icon: Settings, bantuan: 'pengaturan' },
];
