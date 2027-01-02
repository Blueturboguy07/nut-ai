"""One sheet from many pictures: sheet.py out.png width picture..."""
import sys
from PIL import Image, ImageDraw
out, w = sys.argv[1], int(sys.argv[2]); ims = []
for p in sys.argv[3:]:
    i = Image.open(p).convert('RGB'); i = i.resize((w, round(i.height * w / i.width))); t = Image.new('RGB', (w + 8, i.height + 22), 'white')
    t.paste(i, (4, 20)); ImageDraw.Draw(t).text((4, 4), p.split('/')[-1][:-4], fill='red'); ims.append(t)
per = max(1, 1190 // (w + 8)); rows = [ims[k:k + per] for k in range(0, len(ims), per)]
s = Image.new('RGB', (per * (w + 8), sum(max(i.height for i in r) for r in rows)), 'white'); y = 0
for r in rows:
    for k, i in enumerate(r): s.paste(i, (k * (w + 8), y))
    y += max(i.height for i in r)
s.save(out)
