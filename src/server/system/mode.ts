// Penanda mode aplikasi (utama/simulasi) untuk sisi server, dipakai di route handler Next.js.
export type Mode = 'utama' | 'simulasi';

export function modeDariHeaders(headers: Headers, url: string): Mode {
  const h = headers.get('x-kulak-mode');
  if (h) return h === 'simulasi' ? 'simulasi' : 'utama';
  return new URL(url).searchParams.get('mode') === 'simulasi' ? 'simulasi' : 'utama';
}
