import { lazy, Suspense, useEffect } from 'react';
import { createBrowserRouter, Outlet, ScrollRestoration } from 'react-router';
import { Toaster } from 'sonner';
import { FabMenu } from '@/components/fab-menu';
import { BantuanDialog } from '@/components/bantuan';
import { useKulak } from '@/lib/store';
import Beranda from '@/pages/beranda';
import Stok from '@/pages/stok';

// Halaman berat dimuat saat dibuka saja (OCR, master, laporan), supaya aplikasi cepat terbuka di HP
const Catat = lazy(() => import('@/pages/catat'));
const Nota = lazy(() => import('@/pages/nota'));
const Laporan = lazy(() => import('@/pages/laporan'));
const Master = lazy(() => import('@/pages/master'));
const Pindah = lazy(() => import('@/pages/pindah'));
const Opname = lazy(() => import('@/pages/opname'));
const Bantuan = lazy(() => import('@/pages/bantuan'));
const Pengaturan = lazy(() => import('@/pages/pengaturan'));
const Utang = lazy(() => import('@/pages/utang'));

function Layout() {
  const runSync = useKulak((s) => s.runSync);
  useEffect(() => {
    void runSync();
    const online = () => void runSync();
    addEventListener('online', online);
    return () => removeEventListener('online', online);
  }, [runSync]);
  return (
    <>
      <Suspense fallback={<p className="p-6 text-center text-sm text-[var(--muted)]">Memuat…</p>}>
        <Outlet />
      </Suspense>
      <FabMenu />
      <BantuanDialog />
      <Toaster position="top-center" richColors />
      <ScrollRestoration />
    </>
  );
}

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Beranda /> },
      { path: '/catat', element: <Catat /> },
      { path: '/nota', element: <Nota /> },
      { path: '/stok', element: <Stok /> },
      { path: '/pindah', element: <Pindah /> },
      { path: '/opname', element: <Opname /> },
      { path: '/laporan', element: <Laporan /> },
      { path: '/utang', element: <Utang /> },
      { path: '/master', element: <Master /> },
      { path: '/bantuan', element: <Bantuan /> },
      { path: '/pengaturan', element: <Pengaturan /> },
      { path: '*', element: <Beranda /> },
    ],
  },
]);
