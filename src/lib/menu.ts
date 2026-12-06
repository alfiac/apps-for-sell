import { BarChart3, Boxes, Camera, ClipboardCheck, Database, HelpCircle, Home, Settings, Shuffle, type LucideIcon } from 'lucide-react';

// SATU daftar menu untuk seluruh aplikasi: dipakai tombol menu mengambang dan grid di beranda.
export type ItemMenu = { href: string; label: string; icon: LucideIcon };
export const MENU: ItemMenu[] = [
  { href: '/', label: 'Beranda', icon: Home },
  { href: '/catat', label: 'Catat pembelian', icon: Camera },
  { href: '/stok', label: 'Stok & riwayat', icon: Boxes },
  { href: '/pindah', label: 'Pindah stok', icon: Shuffle },
  { href: '/opname', label: 'Opname', icon: ClipboardCheck },
  { href: '/laporan', label: 'Laporan', icon: BarChart3 },
  { href: '/master', label: 'Master data', icon: Database },
  { href: '/bantuan', label: 'Bantuan', icon: HelpCircle },
  { href: '/pengaturan', label: 'Pengaturan', icon: Settings },
];
