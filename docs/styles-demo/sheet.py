"""浅色 / 深色两套色板的对比总览图：2 列（模式）× 2 行（书架 / 写作页）。"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
PNG = HERE / "png"

SANS = "/System/Library/Fonts/Hiragino Sans GB.ttc"
SERIF = "/System/Library/Fonts/Supplemental/Songti.ttc"

W, MARGIN, GAP = 1560, 28, 18
THUMB_W = (W - 2 * MARGIN - GAP) // 2              # 743
CAP_H = 26
HEADER = 152

# (key, caption, source height in the 1440-wide frame). The shelf shot is cropped
# because a three-book library leaves half the page empty — the writing rows keep
# the full frame, where the empty space is the point.
ROWS = [("shelf", "书架", 800), ("project", "写作 · 编辑", 900), ("preview", "写作 · 预览", 900)]
THUMB_H = {row[0]: round(THUMB_W * row[2] / 1440) for row in ROWS}
H = HEADER + sum(CAP_H + THUMB_H[row[0]] + GAP for row in ROWS) - GAP + 46

BG = "#0e1014"
FG = "#f2f4f8"
MUTED = "#8b93a1"
LINE = "#2a2f3a"

COLS = [
    ("light", "浅 色", "米白纸底 · 朱砂只给动作与选中 · 卡片只有描边、没有投影"),
    ("dark", "深 色", "暖墨底 · 同一套排版与度量，只把纸换成夜里"),
]

canvas = Image.new("RGB", (W, H), BG)
draw = ImageDraw.Draw(canvas)

f_title = ImageFont.truetype(SERIF, 26)
f_sub = ImageFont.truetype(SANS, 13)
f_col = ImageFont.truetype(SANS, 17)
f_cap = ImageFont.truetype(SANS, 11)
f_foot = ImageFont.truetype(SANS, 11)

draw.text((MARGIN, 20), "墨台 · 浅色 / 深色", font=f_title, fill=FG)
draw.text(
    (MARGIN, 54),
    "这套图不是画稿，是 src/client 当前渲染出来的样子。浅色 / 深色共用同一份组件样式，"
    "差异只有 theme.ts 里的两组颜色。",
    font=f_sub,
    fill=MUTED,
)

for c, (key, label, hint) in enumerate(COLS):
    x = MARGIN + c * (THUMB_W + GAP)
    draw.text((x, 94), label, font=f_col, fill=FG)
    draw.text((x, 122), hint, font=f_cap, fill=MUTED)

    top = HEADER
    for screen, cap, frame in ROWS:
        h = THUMB_H[screen]
        draw.text((x, top + 7), cap, font=f_cap, fill=MUTED)
        ty = top + CAP_H
        shot = Image.open(PNG / f"{key}-{screen}.png").convert("RGB")
        shot = shot.crop((0, 0, shot.width, round(shot.height * frame / 900)))
        canvas.paste(shot.resize((THUMB_W, h), Image.LANCZOS), (x, ty))
        draw.rectangle([x - 1, ty - 1, x + THUMB_W, ty + h], outline=LINE)
        top = ty + h + GAP

draw.text(
    (MARGIN, H - 30),
    "1440×900 @2x，由真实组件渲染（node scripts/design-shots/build.mjs → sheet.py），不含交互态。",
    font=f_foot,
    fill=MUTED,
)

canvas.save(HERE / "overview.png")
print("wrote", HERE / "overview.png", canvas.size)
