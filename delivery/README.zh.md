# DSH 插件项目结题交付

[English](README.md) | 中文

本项目在 DeepSeek Harness 上实现了 A 自定义搜索、B1 图片预处理、B2 上下文压缩和 B3 并行深度研究。题面三选二的选题为 B1、B2。B3 已实现并纳入最终实验，真实模型对照仍有验收缺口。

## 版本与交付材料

| 项目 | 版本或入口 |
| --- | --- |
| 上游固定基线 | [dsh-v0.2.2-rc.5，`9c2670d3bce5275e0d1610272958121af87787bb`](https://github.com/deepseek-ai/deepseek-harness/commit/9c2670d3bce5275e0d1610272958121af87787bb) |
| 最终代码版本 | [`f385d9367aa3719793c4eea67f4dceeac9ae4d86`](https://github.com/Wayyuanyuan/deepseek-harness/commit/f385d9367aa3719793c4eea67f4dceeac9ae4d86) |
| GitHub 交付分支 | [my-dsh-dev](https://github.com/Wayyuanyuan/deepseek-harness/tree/my-dsh-dev) |
| A 的标准答疑、完整原答和事件日志 | [任务 A 问答](任务A问答.md) |
| B1、B2、B3 完整实验 | [Word 实验报告](实验报告-日志文本版.docx) |
| 插件生命周期与 AI 协作 | [Workflow](Workflow.md) |

代码版本锁定插件和试验脚本。文档由后续提交归档，通过上述固定代码提交复跑。官方根 README、`packages/` 和 `apps/` 与上游基线一致。项目在 workspace 清单与锁文件中登记两个本地 bundle。

## 系统架构

```mermaid
flowchart TD
    Operator["Web 或 SDK 输入"] --> Profile["DSH profile 和 Cordis patch"]
    Profile --> Agent["Agent 循环"]
    Agent --> Pre["agent/pre-step"]
    Pre --> B1["B1：有新图且开启"]
    B1 --> Vision["ctx.llm.stream → 指定视觉模型"]
    Vision --> Session["Session：原问题和可持久化图片描述"]
    Pre --> B2["B2：开关开启"]
    B2 --> Policies["去重 → 工具结果截断 → 历史摘要"]
    Policies --> Session
    Pre --> Session
    Session --> Projection["消息投影与模型请求"]
    Projection --> Main["主模型"]
    Main --> Registry["工具注册表"]
    Registry --> Search["A：custom_search_tool → ctx.web.search"]
    Registry --> Research["B3：deep_research → 子 Agent preset"]
    Research --> Planner["Planner：3–5 个标题"]
    Planner --> Fanout["Executor：按标题并行搜索、读取、摘要"]
    Fanout --> Writer["Writer：按节聚合摘要和来源"]
    Writer --> Validate["插件校验来源 ID 并生成 Markdown"]
    Search --> Session
    Validate --> Session
    Session --> Output["主模型终答与 turn/end"]
    Pre --> Log["A：[turn-log] 终端日志"]
    Registry --> Log
    Session --> Log
```

B1 依赖模型流和 Session 准入。B2 依赖持久化消息、token 计量、工具结果截断器和摘要服务。B3 依赖子 Agent、preset 和搜索抓取能力。B3 的研究子 Agent 通过 A 的 `custom_search_tool` 搜索，由自己的研究 preset 提供受限抓取。B1 与 B2 共用 `agent/pre-step`，两者分别处理新输入和已有历史。B3 只在模型调用注册工具时启动。

## 从源码启动

使用 Node.js 24.9 或更新版本、pnpm 11.28.5。命令在仓库根目录执行。先阅读 [SAFETY.md](../SAFETY.zh.md)。

```sh
pnpm install
pnpm run build
pnpm dsh web
```

源码构建后运行验收测试。A、B1、B2 用隔离 SDK profile，B3 用实际 Web 进程和固定提供方响应。此路径无需模型或搜索密钥。

```sh
node --test assignment/tests/acceptance.test.js assignment/tests/research.test.js
```

### 本机 Web 插件树

执行 `pnpm dsh --profile web --dump-config`。下树节选自本机的 [Web 配置导出](../record_file.md)。

```text
web
├── llm
├── session
├── agent
├── session-persistence-jsonl
├── pwsh-sandbox
├── workspace-controller
├── web-startup
├── webserver
├── web-runtime
├── ui-renderer
├── ui-chat
├── preset-standard
│   ├── tool-pwsh
│   ├── planning → plan-mode
│   └── compaction → compaction-basic
├── preset-ptc → tool-executor-ptc
├── preset-minimal → persistent-shell → terminal-pwsh
└── preset-cordis → tool-cordis
```

### A 自定义搜索

首次创建 `custom-search` profile，再安装 bundle。配置模型和搜索提供方凭据后以日志补丁启动。已有该 profile 时从最后一条命令开始。

```powershell
pnpm dsh --profile custom-search --from-default-profile web --dump-config
pnpm dsh plugin --profile custom-search add ./custom-search-plugin
pnpm dsh --profile custom-search --patch ./custom-search-plugin/turn-logger.patch.yml
```

在 Web 提交[任务 A 问答](任务A问答.md)里的实跑问题，按同一 Session 的 `[turn-log]` 核对搜索前后三条工具事件。

### B1 图片预处理

```powershell
pnpm dsh plugin --profile web add link:./image-preprocess-plugin
pnpm dsh --profile web
```

在 Web 通用设置打开图片预处理，选择支持图片输入的视觉提供方和模型。上传图片后，视觉模型接收原图与问题，主模型接收问题及描述。描述进入持久化的用户消息，恢复和分叉沿用该记录。原生对照关闭该设置。公开样本准备和 Web 复跑见[B1 评测说明](../assignment/ACCEPTANCE.md)。

### B2 上下文压缩

```powershell
$env:DSH_CONTEXT_COMPRESSION = 'true'
$env:DSH_CONTEXT_STRATEGIES = 'deduplicate,truncate-tool-results,summarize-history'
pnpm dsh --profile custom-search --patch ./context-compression-plugin/cordis.patch.yml
```

改为 `DSH_CONTEXT_COMPRESSION=false` 并重启可做关闭组。运行时插件对相同纯文本输出去重，对长工具结果保留头尾，并在历史达到阈值时写入摘要。Session 恢复时沿用已记录的替换和摘要。公开 LongBench 八组复跑使用 `DSH_EVAL_LONGBENCH_MATRIX=full`，完整配置见[B2 评测说明](../assignment/ACCEPTANCE.md#b2-上下文压缩对照)。

### B3 并行深度研究

```powershell
pnpm dsh --profile custom-search --patch ./deep-research-plugin/cordis.patch.yml
```

选择标准模式并向主模型请求调用 `deep_research`。工具按 Planner、并行 Executor、Writer 三阶段运行。研究子 Agent 的输入与来源按章节隔离。Writer 使用摘要和经核验的来源，输出带编号引用的 Markdown。单 Agent 对照启动相同 profile 时省略此 patch。真实服务复跑见[B3 评测说明](../deep-research-plugin/README.zh.md#b3-evaluation)。
