"""Gambar nota dari tests/fixtures/nota-variasi.json dalam beberapa kondisi foto, untuk uji OCR offline.

    python3 scripts/uji-ocr/buat_gambar.py <folder-keluaran>

Kondisi: bersih, miring (2,5 derajat + bayangan meja), redup (kontras rendah, cahaya tidak rata, bintik),
buram (goyang/blur). Butuh Pillow. Hasil: <id>__<kondisi>.png
"""
import json, random, sys, pathlib
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/uji-ocr')
OUT.mkdir(parents=True, exist_ok=True)
FONT = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 22)
random.seed(7)


def kertas(lines):
    w = max(FONT.getlength(l) for l in lines) + 60
    h = len(lines) * 32 + 60
    img = Image.new('L', (int(w), int(h)), 250)
    d = ImageDraw.Draw(img)
    for i, l in enumerate(lines):
        d.text((30, 30 + i * 32), l, font=FONT, fill=25)
    return img


def miring(img):
    meja = Image.new('L', (img.width + 120, img.height + 120), 120)
    meja.paste(img, (60, 60))
    return meja.rotate(2.5, resample=Image.BICUBIC, fillcolor=120)


def redup(img):
    img = ImageEnhance.Contrast(img).enhance(0.45)
    w, h = img.size
    grad = Image.linear_gradient('L').resize((w, h)).rotate(90, expand=False)
    img = Image.blend(img, grad, 0.25)
    px = img.load()
    for _ in range(w * h // 60):
        x, y = random.randrange(w), random.randrange(h)
        px[x, y] = random.randrange(90, 200)
    return img


def buram(img):
    return img.filter(ImageFilter.GaussianBlur(1.4))


KONDISI = {
    'bersih': lambda i: i,
    'miring': miring,
    'redup': redup,
    'buram': buram,
}

for v in json.loads((ROOT / 'tests/fixtures/nota-variasi.json').read_text()):
    dasar = kertas(v['lines'])
    for nama, f in KONDISI.items():
        f(dasar.copy()).convert('RGB').save(OUT / f"{v['id']}__{nama}.png")
print('ok', OUT)
