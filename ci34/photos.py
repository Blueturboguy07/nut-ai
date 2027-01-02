"""Three made-up camera photos (small, 12 MP, 50 MP) and one long screenshot."""
import sys, os
from PIL import Image, ImageDraw, ImageFilter
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
def plate(w, h, q, name):
    s = Image.new('RGB', (900, 1200), (120, 84, 52)); d = ImageDraw.Draw(s)
    d.ellipse((90, 240, 810, 960), fill=(240, 238, 230)); d.ellipse((190, 340, 710, 860), fill=(196, 120, 44))
    for i in range(1200):
        x, y = 230 + (i * 97) % 440, 380 + (i * 61) % 440
        d.rectangle((x, y, x + 9, y + 4), fill=((150 + i * 7) % 90 + 150, (90 + i * 5) % 80 + 90, 30 + i % 40))
    s = s.filter(ImageFilter.GaussianBlur(0.6)).resize((w, h), Image.BICUBIC)
    n = Image.effect_noise((w, h), 26).convert('RGB')
    Image.blend(s, n, 0.10).save(f'{out}/{name}.jpg', quality=q); print(name, w, h, os.path.getsize(f'{out}/{name}.jpg') // 1024, 'KB')
plate(900, 1200, 85, 'small'); plate(3000, 4000, 97, 'p12'); plate(6120, 8160, 92, 'p50'); plate(1080, 7000, 90, 'long')
# A photo as a phone saves it: the pixels lie on the side, and EXIF says "turn me".
t = Image.open(f'{out}/p12.jpg').rotate(90, expand=True); e = Image.Exif(); e[274] = 6; t.save(f'{out}/turned.jpg', quality=90, exif=e.tobytes()); print('turned', t.size)
