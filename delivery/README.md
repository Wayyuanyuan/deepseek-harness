# DSH plugin project delivery

English | [中文](README.zh.md)

This project implements A custom search, B1 image preprocessing, B2 context compression, and B3 parallel deep research on DeepSeek Harness. B1 and B2 are the two selected options. B3 is implemented and included in the experiments. The live-model comparison still has acceptance gaps.

## Versions and deliverables

| Item | Version or entry point |
| --- | --- |
| Pinned upstream baseline | [dsh-v0.2.2-rc.5, `9c2670d3bce5275e0d1610272958121af87787bb`](https://github.com/deepseek-ai/deepseek-harness/commit/9c2670d3bce5275e0d1610272958121af87787bb) |
| Final code revision | [`f385d9367aa3719793c4eea67f4dceeac9ae4d86`](https://github.com/Wayyuanyuan/deepseek-harness/commit/f385d9367aa3719793c4eea67f4dceeac9ae4d86) |
| GitHub delivery branch | [my-dsh-dev](https://github.com/Wayyuanyuan/deepseek-harness/tree/my-dsh-dev) |
| Task A FAQ, complete answer, and event log | [Task A FAQ](任务A问答.md) |
| B1, B2, and B3 experiments | [Word experiment report](实验报告-日志文本版.docx) |
| Plugin lifecycle and AI coding record | [Workflow](Workflow.md) |

The code revision pins the plugins and experiment scripts. A later commit archives the delivery documents. The official root README files, `packages/`, and `apps/` match the upstream baseline. The pnpm workspace manifest and lockfile register two local bundles.

## System architecture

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

B1 uses model streaming and Session message admission. B2 uses persistent messages, token accounting, the tool-result pruner, and the summarizer. B3 uses subagents, presets, search, and fetch. B3 researchers use A's `custom_search_tool` and the fetch tool provided by their preset. B1 and B2 share `agent/pre-step` and process new inputs and existing history respectively. B3 starts when the model calls its registered tool.

## Start from source

Use Node.js 24.9 or later and pnpm 11.28.5. Run the commands from the repository root. Read [SAFETY.md](../SAFETY.md) first.

```sh
pnpm install
pnpm run build
pnpm dsh web
```

Run the acceptance tests after building. A, B1, and B2 use an isolated SDK profile. B3 starts a real Web process with fixed provider responses. This path requires no model or search keys.

```sh
node --test assignment/tests/acceptance.test.js assignment/tests/research.test.js
```

### Local Web plugin tree

Run `pnpm dsh --profile web --dump-config`. The tree below is an excerpt from the [local Web configuration record](../record_file.md).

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

### A custom search

Create the `custom-search` profile and install the bundle. Configure the model and search service credentials and start with the logging patch. For an existing profile with the bundle installed, use the last command.

```powershell
pnpm dsh --profile custom-search --from-default-profile web --dump-config
pnpm dsh plugin --profile custom-search add ./custom-search-plugin
pnpm dsh --profile custom-search --patch ./custom-search-plugin/turn-logger.patch.yml
```

Submit the question from the [Task A FAQ](任务A问答.md) in Web. Use the `[turn-log]` records for that Session to verify the tool call, execution, and result.

### B1 image preprocessing

```powershell
pnpm dsh plugin --profile web add link:./image-preprocess-plugin
pnpm dsh --profile web
```

Enable image preprocessing in Web general settings and select a route that accepts images. The vision model receives the image and question. The main model receives the question and caption. The caption is stored in the admitted user message and reused after resume and fork. Disable preprocessing for the native control. See [B1 evaluation](../assignment/ACCEPTANCE.md) for public sample preparation and the Web comparison.

### B2 context compression

```powershell
$env:DSH_CONTEXT_COMPRESSION = 'true'
$env:DSH_CONTEXT_STRATEGIES = 'deduplicate,truncate-tool-results,summarize-history'
pnpm dsh --profile custom-search --patch ./context-compression-plugin/cordis.patch.yml
```

Set `DSH_CONTEXT_COMPRESSION=false` and restart for the control. The plugin deduplicates identical text results, keeps the head and tail of long results, and stores summaries when history meets the threshold. Resume reuses durable replacements and summaries. Set `DSH_EVAL_LONGBENCH_MATRIX=full` for eight LongBench variants. See the [B2 evaluation](../assignment/ACCEPTANCE.md#b2-上下文压缩对照) for the full setup.

### B3 parallel deep research

```powershell
pnpm dsh --profile custom-search --patch ./deep-research-plugin/cordis.patch.yml
```

Select standard mode and request `deep_research`. The tool runs Planner, parallel Executors, and Writer. Researchers have separate inputs and sources. Writer uses their summaries and validated sources to produce Markdown with numbered references. Start the same profile without the patch for the single-Agent control. See [B3 evaluation](../deep-research-plugin/README.md#b3-evaluation) to rerun the live comparison.
