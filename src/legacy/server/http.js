// Helper HTTP bersama untuk fungsi di /api (format Request/Response standar web).

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

// Token sederhana: jika APP_TOKEN di-set di server, setiap request wajib membawa header x-app-token yang sama.
// Jika APP_TOKEN kosong, semua request diterima (hanya untuk uji coba).
export function checkToken(request, env = process.env) {
  const expected = env.APP_TOKEN;
  if (!expected) return null;
  const got = request.headers.get('x-app-token');
  if (got !== expected) return json({ error: 'Token aplikasi salah atau belum diisi.' }, 401);
  return null;
}

export function serverError(err) {
  console.error(err);
  return json({ error: 'Terjadi kesalahan di server.', detail: String(err?.message ?? err) }, 500);
}
