"""ER 图渲染基础组件：SVG 片段、配色与字体。

配色取自 diagram-design 技能的默认样式（浅色）。
中文标签在字体栈中追加 Noto Sans SC / 微软雅黑作为回退。
"""

from __future__ import annotations

PAPER = "#f5f5f5"
INK = "#2d3142"
MUTED = "#4f5d75"
SOFT = "#5a6580"
ACCENT = "#bf4520"
ACCENT_TINT = "rgba(191,69,32,0.08)"
RULE = "rgba(45,49,66,0.12)"
RULE_STRONG = "rgba(45,49,66,0.22)"
INK_02 = "rgba(45,49,66,0.02)"
INK_04 = "rgba(45,49,66,0.04)"
INK_20 = "rgba(45,49,66,0.20)"
INK_35 = "rgba(45,49,66,0.35)"
INK_40 = "rgba(45,49,66,0.40)"
WHITE = "#ffffff"

SANS = "'Geist', 'Noto Sans SC', 'Microsoft YaHei', system-ui, sans-serif"
MONO = "'Geist Mono', 'Noto Sans SC', ui-monospace, monospace"

FONT_LINK = (
    '<link href="https://fonts.googleapis.com/css2?'
    'family=Instrument+Serif:ital@0;1&amp;family=Geist:wght@400;500;600&amp;'
    'family=Geist+Mono:wght@400;500;600&amp;'
    'family=Noto+Sans+SC:wght@400;500;600&amp;display=swap" rel="stylesheet">'
)


def esc(text: str) -> str:
    return (
        text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def text(x: float, y: float, value: str, *, size: int, fill: str = INK,
         family: str = SANS, weight: int | None = None, anchor: str = "start",
         spacing: float | None = None) -> str:
    attrs = [
        f'x="{x:g}"', f'y="{y:g}"', f'fill="{fill}"', f'font-size="{size}"',
        f'font-family="{family}"',
    ]
    if weight:
        attrs.append(f'font-weight="{weight}"')
    if anchor != "start":
        attrs.append(f'text-anchor="{anchor}"')
    if spacing:
        attrs.append(f'letter-spacing="{spacing}"')
    return f"<text {' '.join(attrs)}>{esc(value)}</text>"


def rect(x: float, y: float, w: float, h: float, *, fill: str, stroke: str = "none",
         width: float = 1, radius: float = 6, dash: str | None = None) -> str:
    attrs = [
        f'x="{x:g}"', f'y="{y:g}"', f'width="{w:g}"', f'height="{h:g}"',
        f'rx="{radius:g}"', f'fill="{fill}"', f'stroke="{stroke}"',
        f'stroke-width="{width:g}"',
    ]
    if dash:
        attrs.append(f'stroke-dasharray="{dash}"')
    return f"<rect {' '.join(attrs)}/>"


def line(x1: float, y1: float, x2: float, y2: float, *, stroke: str = RULE_STRONG,
         width: float = 1, dash: str | None = None) -> str:
    attrs = [
        f'x1="{x1:g}"', f'y1="{y1:g}"', f'x2="{x2:g}"', f'y2="{y2:g}"',
        f'stroke="{stroke}"', f'stroke-width="{width:g}"',
    ]
    if dash:
        attrs.append(f'stroke-dasharray="{dash}"')
    return f"<line {' '.join(attrs)}/>"


def page(title_id: str, title: str, desc_id: str, desc: str, view_w: int, view_h: int,
         body: str, heading: str, eyebrow: str) -> str:
    """包裹为 diagram-design 技能要求的自包含 HTML 页面。"""
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{esc(heading)}</title>
  {FONT_LINK}
  <style>
    *, *::before, *::after {{ box-sizing: border-box; margin: 0; padding: 0; }}
    body {{
      font-family: {SANS};
      background: {PAPER};
      color: {INK};
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 3rem 2rem;
    }}
    .frame {{ max-width: 1760px; width: 100%; }}
    .eyebrow {{
      font-family: {MONO};
      font-size: 0.66rem;
      font-weight: 500;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: {MUTED};
      margin-bottom: 0.5rem;
    }}
    h1 {{
      font-family: 'Instrument Serif', 'Noto Serif SC', serif;
      font-size: clamp(1.5rem, 2.4vw + 0.75rem, 2rem);
      font-weight: 400;
      letter-spacing: -0.02em;
      line-height: 1.15;
      color: {INK};
      margin-bottom: 1.5rem;
    }}
    .diagram-container {{ width: 100%; overflow-x: auto; }}
    svg {{ width: 100%; min-width: {view_w}px; display: block; }}
    @media print {{
      .diagram-container {{ overflow-x: visible; }}
      svg {{ min-width: 0; }}
    }}
  </style>
</head>
<body>
  <div class="frame">
    <p class="eyebrow">{esc(eyebrow)}</p>
    <h1>{esc(heading)}</h1>
    <div class="diagram-container">
      <svg viewBox="0 0 {view_w} {view_h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="{title_id} {desc_id}">
        <title id="{title_id}">{esc(title)}</title>
        <desc id="{desc_id}">{esc(desc)}</desc>
{body}
      </svg>
    </div>
  </div>
</body>
</html>
"""
