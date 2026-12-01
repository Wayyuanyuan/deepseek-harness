---
description: "安装 Harness 搜索工具，返回最多三条网页结果的标题、链接与摘要。"
kind: "package-bundle"
---

# 自定义搜索工具

[English](README.md) | 中文

## 概要

通过 `custom_search_tool` 向 Agent 查询近期事件。工具调用 profile 配置的 Harness 网页搜索提供方，可使用 DeepSeek Search，并按提供方的顺序返回最多三条来源。

## 目录

- [安装并运行](#install)
- [打印一轮事件](#turn-log)
- [结果字段](#results)

<a id="install"></a>
## 安装并运行

在仓库根目录创建名为 `custom-search` 的独立 Web profile。如果该名称已被使用，请换一个新名称，因为 `--from-default-profile` 会替换目标 profile。

```powershell
pnpm dsh --profile custom-search --from-default-profile web --dump-config
pnpm dsh plugin --profile custom-search add ./custom-search-plugin
pnpm dsh --profile custom-search --dump-config
pnpm dsh --profile custom-search
```

在第二次配置导出中确认出现 `dsh-custom-search-plugin` 层和 `custom-search-tool` 条目。配置好模型和搜索凭据后，在 Web 界面提问：“请用 `custom_search_tool` 查找上周发布的 LLM 新模型，列出发布日期并附上来源链接。”

工具沿用 profile 的搜索提供方和凭据。可在 Web 搜索设置中选择已注册的提供方，也可沿用 profile 的默认选择。如果提供方报告当前模型路由无法通过认证，请配置该提供方的凭据以启用工具。

<a id="turn-log"></a>
## 打印一轮事件

用可选日志补丁启动 Web profile，然后提交演示问题。

```powershell
pnpm dsh --profile custom-search --patch ./custom-search-plugin/turn-logger.patch.yml
```

在服务终端查看带 `[turn-log]` 前缀的日志。补丁会打印加载期间开始的每一轮，包括该轮的全部会话事件，以及实际触发的 `agent/pre-step` 和 `tools/execute` 钩子。并行会话的日志可能交错。用 `sessionId` 和 `turn` 定位某一轮，`line` 表示日志顺序，`seq` 表示会话事件顺序，`callId` 用于关联调用和结果。工具入参和返回内容可在 Web 工具卡片中查看。

在仓库根目录执行 `node custom-search-plugin/verify-turn.js <terminal-log> <session-log> [new-report.json]` 核验实跑记录。使用同一会话的 JSONL 文件，支持 Zstandard 压缩。检查要求事件顺序完整，三条结果均有标题、链接和摘要，最终回答引用其中的来源。

<a id="results"></a>
## 结果字段

每条结果包含 `title`、`link` 和 `summary`。缺少标题时使用链接。缺少摘要时使用搜索片段，两者均缺失时返回空字符串。无匹配时返回零条结果。提供方调用失败时，错误由 Harness 工具注册表报告。

[Harness 组合包安装文档](https://deepseek-harness.github.io/deepseek-harness/develop/basic/publish)
