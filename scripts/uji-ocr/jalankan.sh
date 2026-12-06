#!/usr/bin/env bash
# Uji OCR offline dari awal sampai akhir: gambar nota → tesseract (mesin yang sama dengan tesseract.js)
# → (bila keyakinan < 80: rapikan gambar lalu baca ulang) → parser → nilai.
# Butuh: python3 + Pillow + numpy, tesseract 5 dengan bahasa ind dan eng, node 22.
#   bash scripts/uji-ocr/jalankan.sh [folder-kerja]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
K="${1:-/tmp/uji-ocr}"
FX="$ROOT/tests/fixtures/nota-variasi.json"
rm -rf "$K" && mkdir -p "$K"/{gambar,asli,raw,raw_rapi,rapi,ulang,pilih}
python3 "$ROOT/scripts/uji-ocr/buat_gambar.py" "$K/gambar" >/dev/null
ocr() { tesseract "$1" "$2" -l ind+eng --psm 6 >/dev/null 2>&1; tesseract "$1" "$2" -l ind+eng --psm 6 tsv >/dev/null 2>&1; }
export -f ocr
ls "$K"/gambar/*.png | xargs -P 8 -I{} bash -c 'ocr {} '"$K"'/asli/$(basename {} .png)'
python3 - "$K" <<'PY'
import sys, pathlib, numpy as np
from PIL import Image
k = pathlib.Path(sys.argv[1])
for p in (k / 'gambar').glob('*.png'):
    g = np.asarray(Image.open(p).convert('L'), dtype=np.uint8); h, w = g.shape
    (k / 'raw' / f'{p.stem}_{w}x{h}.raw').write_bytes(g.tobytes())
PY
node "$ROOT/scripts/uji-ocr/rapikan.mjs" "$K/raw" "$K/raw_rapi"
python3 - "$K" <<'PY'
import sys, re, pathlib, numpy as np
from PIL import Image
k = pathlib.Path(sys.argv[1])
for p in (k / 'raw_rapi').glob('*.raw'):
    m = re.match(r'(.*)_(\d+)x(\d+)\.raw', p.name); w, h = int(m[2]), int(m[3])
    Image.fromarray(np.frombuffer(p.read_bytes(), dtype=np.uint8).reshape(h, w)).save(k / 'rapi' / f'{m[1]}.png')
PY
ls "$K"/rapi/*.png | xargs -P 8 -I{} bash -c 'ocr {} '"$K"'/ulang/$(basename {} .png)'
python3 - "$K" <<'PY'
import sys, csv, shutil, pathlib
k = pathlib.Path(sys.argv[1])
def yakin(p):
    rows = [r for r in csv.DictReader(open(p), delimiter='\t', quoting=csv.QUOTE_NONE) if r['level'] == '5' and r['text'].strip()]
    n = sum(len(r['text']) for r in rows)
    return sum(float(r['conf']) * len(r['text']) for r in rows) / n if n else 0
for p in (k / 'asli').glob('*.tsv'):
    a = yakin(p); src = 'asli'
    if a < 80 and yakin(k / 'ulang' / p.name) > a: src = 'ulang'
    shutil.copy(k / src / f'{p.stem}.txt', k / 'pilih' / f'{p.stem}.txt')
PY
echo "== Teks bersih (parser saja)"; node "$ROOT/scripts/uji-ocr/nilai.mjs" "$FX" | tail -1
for kondisi in bersih miring redup buram; do
  echo "== $kondisi | OCR saja:        $(node "$ROOT/scripts/uji-ocr/nilai.mjs" "$FX" "$K/asli" "__$kondisi" | tail -1)"
  echo "== $kondisi | OCR + rapikan:   $(node "$ROOT/scripts/uji-ocr/nilai.mjs" "$FX" "$K/pilih" "__$kondisi" | tail -1)"
done
