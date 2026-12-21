"""概念模型：实体清单与画布布局。

概念图只表达实体与关系，不涉及 SQL 类型。关联表（user_roles、role_permissions）
在概念层体现为多对多关系，不单独画成实体，因此图中共 13 个实体。
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Entity:
    key: str        # 表名，同时也是英文名
    cn: str         # 中文名
    domain: str     # 领域
    x: int
    y: int
    attrs: tuple[str, ...] = ()   # 图中展示的关键属性
    width: int = 232              # 方框宽度


BOX_W = 232

# 画布 1640 × 880。三行实体，行距 248。每一行从左到右依次是：
# 三个左侧实体（40 / 376 / 712）、从属实体（1124，略窄）、右端实体（1380，略窄）。
# 行内所有实体等高对齐，因此每一行的领域区块互不重叠；右侧两个实体之间留 24px 通道。
ROW_Y = (88, 336, 584)
SUB_W = 220   # 右侧两个实体的宽度
SUB_X = 1124
END_X = 1380

# 每个领域占一个区块。
ENTITIES: tuple[Entity, ...] = (
    # 第一行：访问控制 + 模型
    Entity("users", "用户", "访问控制", 40, ROW_Y[0], ("用户名", "邮箱", "是否启用", "是否超管")),
    Entity("roles", "角色", "访问控制", 376, ROW_Y[0], ("角色编码", "角色名称")),
    Entity("permissions", "权限", "访问控制", 712, ROW_Y[0], ("权限编码", "权限名称")),
    Entity("models", "模型", "模型", SUB_X, ROW_Y[0], ("显示名称", "模型标识", "是否默认", "状态"), width=SUB_W),
    Entity("model_providers", "模型供应商", "模型", END_X, ROW_Y[0], ("名称", "类型", "端点", "状态"), width=SUB_W),
    # 第二行：提示词 + 工具 + 智能体
    Entity("prompts", "Prompt 模板", "提示词", 40, ROW_Y[1], ("名称", "分类", "正文", "当前版本")),
    Entity("prompt_versions", "Prompt 版本", "提示词", 376, ROW_Y[1], ("版本号", "内容快照", "是否当前")),
    Entity("tools", "工具", "工具", 712, ROW_Y[1], ("名称", "类型", "配置", "状态")),
    Entity("agents", "智能体", "智能体", SUB_X, ROW_Y[1], ("名称", "类型", "配置", "当前版本", "状态"), width=SUB_W),
    Entity("agent_versions", "智能体版本", "智能体", END_X, ROW_Y[1], ("版本号", "配置快照", "是否当前"), width=SUB_W),
    # 第三行：知识库
    Entity("knowledge_bases", "知识库", "知识库", 40, ROW_Y[2], ("名称", "分段策略", "检索策略", "状态")),
    Entity("documents", "文档", "知识库", 376, ROW_Y[2], ("文件名", "文件类型", "处理状态")),
    Entity("segments", "分段", "知识库", 712, ROW_Y[2], ("位置序号", "内容", "命中次数")),
)

BY_KEY = {e.key: e for e in ENTITIES}
