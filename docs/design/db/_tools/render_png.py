"""把图 HTML 渲染为高清 PNG。

diagram-design 技能的导出脚本依赖 Playwright，而本机未安装，按技能规定不自动安装。
这里改用系统自带的无头 Edge 渲染：页面按「1 个画布单位 = scale 个设备像素」铺开，
窗口大小正好等于 SVG 的 viewBox，再配合设备缩放系数，得到与 Playwright 导出等价的结果。

用法：在 docs/design/db 目录下执行 python -m _tools.render_png [scale]
"""

from __future__ import annotations

import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML_DIR = Path(__file__).resolve().parent / "diagram" / "html"
EDGE = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")

# 追加到源页面 <head> 中的样式：去掉页面留白与标题，让 SVG 按像素尺寸铺满窗口。
# 这里只包含 CSS 规则本身，由 render() 包进 <style> 标签。
_SHIM = """
  html, body {{ margin: 0 !important; padding: 0 !important; background: transparent !important; }}
  body {{ display: block !important; min-height: 0 !important; }}
  .frame, .diagram-container {{ max-width: none !important; width: auto !important;
    overflow: visible !important; margin: 0 !important; padding: 0 !important; }}
  .eyebrow, h1 {{ display: none !important; }}
  svg {{ display: block !important; width: {w}px !important; min-width: 0 !important;
    height: {h}px !important; }}
"""


def view_box(html: str) -> tuple[int, int]:
    match = re.search(r'<svg viewBox="0 0 (\d+) (\d+)"', html)
    if not match:
        raise ValueError("未找到 SVG viewBox")
    return int(match.group(1)), int(match.group(2))


def render(html_path: Path, png_path: Path, scale: int = 3) -> tuple[int, int]:
    width, height = view_box(html_path.read_text(encoding="utf-8"))
    with tempfile.TemporaryDirectory(prefix="er_png_") as tmp:
        # 与源文件同目录才能继承其字体链接；这里把源文件内容原样读入，
        # 只在外层追加一段覆盖页面留白的样式。
        source = html_path.read_text(encoding="utf-8")
        styled = source.replace("</head>", f"<style>{_SHIM.format(w=width, h=height)}</style></head>", 1)
        staged = Path(tmp) / html_path.name
        staged.write_text(styled, encoding="utf-8")
        cmd = [
            str(EDGE), "--headless=new", "--disable-gpu", "--hide-scrollbars",
            "--force-device-scale-factor=%d" % scale,
            "--window-size=%d,%d" % (width, height),
            "--virtual-time-budget=8000",
            "--screenshot=%s" % png_path.resolve().as_posix(),
            staged.resolve().as_uri(),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
        if not png_path.exists():
            raise RuntimeError(f"Edge 未生成截图：{proc.stderr[-800:]}")
    return width * scale, height * scale


def main() -> int:
    scale = int(sys.argv[1]) if len(sys.argv) > 1 else 3
    if not EDGE.exists():
        print(f"未找到 Edge：{EDGE}")
        return 1
    ok = True
    for html_path in sorted(HTML_DIR.glob("er_*.html")):
        png_path = ROOT / html_path.with_suffix(".png").name
        size = render(html_path, png_path, scale)
        print(f"{html_path.name} -> {png_path.name}  {size[0]}×{size[1]} px")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
