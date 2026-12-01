# PRD A｜从源码启动到自定义搜索

## 目标

让评审能基于固定版本启动 DSH Web，输入一个需要近期信息的问题，看到 Agent 调用自定义搜索工具并给出回答，再通过终端日志核对同一轮的执行过程。A 为必选项。

## 范围

- 固定开发所基于的上游 commit，在根 README 写出完整 hash 和复现步骤。从源码执行 `pnpm install`、`pnpm run build` 和 `pnpm dsh web`。
- 执行 `pnpm dsh --profile web --dump-config`，保留本机 Web profile 的导出结果，在根 README 画出本机实际启动的插件树，可简化。
- 编写最小 Cordis 插件，通过 `ctx.tools` 注册 `custom_search_tool`。调用 DeepSeek Search 或其他搜索 API，返回排名前 3 条结果，每条包含标题、链接和摘要。
- 记录一次完整搜索回合的终端日志。运行前阅读 [SAFETY.md](../SAFETY.md)，开发前阅读 [架构](../docs/architecture.md)、[Cordis 入门](../docs/cordis-primer.md)和[扩展示例](../docs/cookbook/extension-cookbook.md)。

## 验收条件

| 编号 | 通过条件 | 证据 |
| --- | --- | --- |
| A-01 | 使用 README 所述步骤从源码启动 Web，README 写明固定的上游 commit。 | 根 README 和启动记录 |
| A-02 | README 的简化插件树来自本机 Web profile，系统架构图标明自定义插件所用扩展点。 | 配置导出和 README 图示 |
| A-03 | 在 Web 中提交时效性问题，例如“上周发布的 LLM 新模型有哪些？”。Agent 实际调用 `custom_search_tool`，工具返回前 3 条结果的标题、链接和摘要，Agent 根据检索结果回答。 | 同一次运行的输入、工具结果和最终回答 |
| A-04 | 终端日志可关联到上述同一轮，按顺序覆盖 `turn/start → agent/pre-step → step/start → tool/call → tools/execute → tool/result → turn/end`。允许穿插其他事件。 | 完整回合终端日志 |

## 项目级交付

- **实现约束**以 Cordis 插件和 patch 改变原生行为，保持框架核心不变。若现有扩展点无法实现目标，题面允许修改 runtime，但要在文档中说明插件机制的局限、修改位置及其对原生行为的影响。
- **代码仓库链接**提供完整源码、必要测试、根 README，以及 A 的事件日志和问题回答。根 README 包含运行方法、固定 commit 和标明扩展点的系统架构图。
- **演示视频**录下从输入 Query 到产出结果的全过程，同屏展示终端日志，并对比插件开启和关闭时的行为。
- **实验报告**记录所选 B 项的对照结果。题面交付段明确点名 B2 的量化数据，并建议给 B1、B3 提供对比表和结论。若选择 B1 和 B3，可向出题方确认 B2 报告要求的适用范围。
- **`WORKFLOW.md`**记录用过的 AI 编程工具和 `AGENTS.md`、`CLAUDE.md` 等指引的用法，收录至少 3 段关键 prompt 或对话，其中至少 1 段包含 AI 出错和人工纠正，并交代人机分工和一次失败尝试的复盘。

题面依据为《实习项目：DSH 插件》第 1 页项目背景、必选项 A，以及第 2 页可选项、工作流记录和交付物。
