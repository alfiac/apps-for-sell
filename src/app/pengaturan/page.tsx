'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { PageLayout } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { KEY } from '@/lib/api';

export default function Pengaturan() {
  const [token, setToken] = useState('');
  const [mode, setMode] = useState('utama');
  const qc = useQueryClient();
  useEffect(() => {
    setToken(localStorage.getItem(KEY.token) ?? '');
    setMode(localStorage.getItem(KEY.mode) === 'simulasi' ? 'simulasi' : 'utama');
  }, []);

  return (
    <PageLayout title="Pengaturan">
      <Card title="Token aplikasi">
        <form
          className="flex gap-2"
          onSubmit={(e) => { e.preventDefault(); localStorage.setItem(KEY.token, token.trim()); qc.invalidateQueries(); toast.success('Token disimpan.'); }}
        >
          <Field label="Token (sama dengan APP_TOKEN di server)"><Input value={token} onChange={(e) => setToken(e.target.value)} type="password" /></Field>
          <Button type="submit" className="self-end">Simpan</Button>
        </form>
      </Card>
      <Card title="Mode data">
        <div className="grid grid-cols-2 gap-2">
          {(['utama', 'simulasi'] as const).map((m) => (
            <Button
              key={m}
              variant={mode === m ? 'default' : 'outline'}
              onClick={() => { localStorage.setItem(KEY.mode, m); window.location.reload(); }}
            >
              {m === 'utama' ? 'Data asli' : 'Simulasi'}
            </Button>
          ))}
        </div>
        <p className="mt-2 text-xs text-[var(--muted)]">Simulasi memakai database terpisah, aman untuk mencoba.</p>
      </Card>
    </PageLayout>
  );
}
