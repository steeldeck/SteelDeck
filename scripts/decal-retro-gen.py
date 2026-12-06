# vinil RETRO original: "ATOMIC" / "DRAG" em itálico com riscas de velocidade (máscara branca em fundo transparente)
from PIL import Image, ImageDraw, ImageFont
import sys
K = 8; W, H = 336 * K, 172 * K
im = Image.new('L', (W, H), 0); d = ImageDraw.Draw(im)
big = ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf', 74 * K)
mid = ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf', 56 * K)
d.text((24 * K, 0 * K), 'ATOMIC', font=big, fill=255)
d.text((110 * K, 88 * K), 'DRAG', font=mid, fill=255)
# riscas de velocidade a seguir a DRAG e por baixo de ATOMIC
for i, (x0, y, w) in enumerate([(272, 110, 54), (282, 128, 44), (292, 146, 34)]):
    d.polygon([(x0 * K, y * K), ((x0 + w) * K, y * K), ((x0 + w - 6) * K, (y + 10) * K), ((x0 - 6) * K, (y + 10) * K)], fill=255)
for i, (x0, y, w) in enumerate([(36, 110, 62), (46, 128, 52), (56, 146, 42)]):
    d.polygon([(x0 * K, y * K), ((x0 + w) * K, y * K), ((x0 + w - 6) * K, (y + 10) * K), ((x0 - 6) * K, (y + 10) * K)], fill=255)
im = im.transform((W, H), Image.AFFINE, (1, 0.22, -0.11 * H, 0, 1, 0), resample=Image.BICUBIC)  # itálico
def save(path, size):
    w, h = size; k = min(w / W, h / H); m = im.resize((round(W * k), round(H * k)), Image.LANCZOS)
    a = Image.new('L', size, 0); a.paste(m, ((w - m.width) // 2, (h - m.height) // 2))
    out = Image.new('RGBA', size, (255, 255, 255, 0)); out.putalpha(a); out.save(path, 'WEBP', lossless=True)
# uso: decal-retro-gen.py <pasta assets>  → decal_retro.webp (ícone, 336×172) e decalhi_retro.webp (no carro, 675×266)
save(sys.argv[1] + '/decal_retro.webp', (336, 172))
save(sys.argv[1] + '/decalhi_retro.webp', (675, 266))
