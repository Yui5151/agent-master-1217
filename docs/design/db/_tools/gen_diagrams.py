"""生成概念模型图与物理模型图的 HTML。

用法：在 docs/design/db 目录下执行 python -m _tools.gen_diagrams
PNG 由这些 HTML 渲染得到，见 render_png.py。
"""

from __future__ import annotations

from pathlib import Path

from .diagram import base, concept_render, physical_layouts

ROOT = Path(__file__).resolve().parent.parent
HTML_DIR = Path(__file__).resolve().parent / "diagram" / "html"
HTML_DIR = Path(__file__).resolve().parent / "diagram" / "html"


def _physical(layout, title: str, desc: str, heading: str) -> dict:
    """把一个物理图布局包装成页面定义，并在底部附上图例。

    layout.legend() 会为图例加高画布并返回图例的 SVG，因此必须在读取画布尺寸之前调用。
    """
    legend = layout.legend()
    return {
        "file": f"er_physical_{title}.html",
        "title": f"辰光 Agent 平台 · 物理模型 · {heading}",
        "heading": f"辰光 Agent 平台 · 物理数据模型 · {heading}",
        "eyebrow": "物理模型 · Database Schema · Diagram Design",
        "desc": desc,
        "size": (layout.width, layout.height),
        "render": lambda: layout.render() + "\n" + legend,
    }


PAGES = (
    {
        "file": "er_conceptual.html",
        "title": "辰光 Agent 平台 · 概念模型",
        "heading": "辰光 Agent 平台 · 概念数据模型",
        "eyebrow": "概念模型 · ER · Diagram Design",
        "desc": "辰光 Agent 平台的概念数据模型：13 个实体按访问控制、模型、提示词、工具、知识库、智能体六个领域划分，用户与角色、角色与权限为多对多关系，模型供应商、Prompt、知识库、智能体各自带一对多的从属实体。",
        "size": (1640, 880),
        "render": concept_render.render,
    },
    _physical(
        physical_layouts.access_control(), "access",
        "物理数据模型之访问控制：用户、角色、权限三张表，以及用户角色、角色权限两张关联表，共四个外键，删除动作均为级联删除。",
        "访问控制",
    ),
    _physical(
        physical_layouts.model_agent(), "model_agent",
        "物理数据模型之模型与智能体：模型供应商、模型、智能体、智能体版本四张表，删除模型时智能体的外键被置空，其余为级联删除。",
        "模型与智能体",
    ),
    _physical(
        physical_layouts.prompt_tool(), "prompt_tool",
        "物理数据模型之提示词与工具：Prompt 与其版本表为一对多并级联删除，工具表独立，不与其他表建立外键。",
        "提示词与工具",
    ),
    _physical(
        physical_layouts.knowledge(), "knowledge",
        "物理数据模型之知识库：知识库、文档、分段三张表逐级一对多，分段同时引用知识库与文档，删除动作均为级联删除。",
        "知识库",
    ),
)


def main() -> None:
    for page in PAGES:
        width, height = page["size"]
        html = base.page(
            f"{Path(page['file']).stem}-title", page["title"],
            f"{Path(page['file']).stem}-desc", page["desc"],
            width, height, page["render"](), page["heading"], page["eyebrow"],
        )
        target = HTML_DIR / page["file"]
        target.write_text(html, encoding="utf-8", newline="\n")
        print(f"wrote {target.name} ({len(html)} chars)")


if __name__ == "__main__":
    main()
