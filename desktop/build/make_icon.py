from PIL import Image, ImageDraw, ImageFont
import os

base = r"E:\工作计划\计划管理\ProjectManage\desktop\build"
os.makedirs(base, exist_ok=True)
sizes = [256, 128, 64, 48, 32, 24, 16]
img = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle([8, 8, 247, 247], radius=48, fill=(47, 107, 255, 255))
d.rounded_rectangle([8, 8, 247, 120], radius=48, fill=(88, 141, 255, 255))
try:
    font = ImageFont.truetype(r"C:\Windows\Fonts\arialbd.ttf", 150)
except Exception:
    font = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 150)
d.text((128, 138), "P", font=font, fill=(255, 255, 255, 255), anchor="mm")
# 小字条：表示需求清单
d.rounded_rectangle([64, 196, 192, 214], radius=9, fill=(255, 255, 255, 210))

img.save(os.path.join(base, "icon.ico"), sizes=[(s, s) for s in sizes])
img.save(os.path.join(base, "icon.png"))
print("icon.ico", os.path.getsize(os.path.join(base, "icon.ico")), "bytes")
