"""生成扩展图标：深蓝圆角方块 + 白色"遮挡条"，示意把敏感词盖住。只在开发时跑一次。"""
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
for size in (16, 48, 128):
    s = size * 4
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s // 5, fill=(31, 64, 145, 255))
    pad = s // 5
    h = s // 9
    gap = s // 7
    y = pad + s // 14
    d.rounded_rectangle([pad, y, s - pad, y + h], radius=h // 2, fill=(255, 255, 255, 235))
    y += gap + h // 2
    d.rounded_rectangle([pad, y, pad + (s - 2 * pad) * 0.45, y + h], radius=h // 2, fill=(255, 255, 255, 235))
    d.rounded_rectangle([pad + (s - 2 * pad) * 0.55, y, s - pad, y + h], radius=h // 4, fill=(255, 196, 61, 255))
    y += gap + h // 2
    d.rounded_rectangle([pad, y, pad + (s - 2 * pad) * 0.7, y + h], radius=h // 2, fill=(255, 255, 255, 235))
    im.resize((size, size), Image.LANCZOS).save(os.path.join(HERE, "icon%d.png" % size))
print("ok")
