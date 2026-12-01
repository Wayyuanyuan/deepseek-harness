# DSH 插件项目工作流

本文件记录 DSH 运行链路与开发者使用 AI 编程工具的过程。作业题面第 1 页规定 A、B1、B2 的扩展方式与日志证据。第 2 页规定 B3 的三阶段协作和 AI 工作流记录。

## 运行顺序与扩展点

1. **加载**。DSH CLI 选择 Web 或 SDK profile。Cordis 解析基础配置、客户端 bundle 与启动时传入的多个 patch。A 和 B3 注册工具，B1 与 B2 注册 `agent/pre-step` 钩子。B3 的 patch 增加研究子 Agent preset。用同一 profile 做 A/B 时，每次固定补丁、模型、工具和用户输入，只改变对照项的开关。
2. **输入与步骤准入**。Web 或 SDK 把请求交给 Agent。循环记录 `turn/start`，进入 `agent/pre-step`。B1 在有新图片且开关开启时调用视觉模型，把持久化描述交给主模型。B2 对当前 Session 已有记录做投影。B1 处理本次带图输入，B2 处理历史和工具结果。两者共用步骤钩子，各自依赖 Cordis 的注册顺序与 waterfall 的 `next()` 语义。
3. **B2 策略顺序**。开启多项时按 `DSH_CONTEXT_STRATEGIES` 配置顺序执行。八组公开实验的约定顺序为去重、截断、摘要。去重先合并同一批次内完全相同的成功纯文本结果。截断保留仍可见的长结果头尾。历史达到阈值后，可在下一轮首步写入摘要。原始事实和替换决定都留在 Session。
4. **模型与工具**。DSH 在步骤提交后按 Session 投影构造模型请求。A 在模型调用 `custom_search_tool` 时调用 profile 的搜索服务，并返回前三条结果。A 的日志插件按同一轮输出 `turn/start → agent/pre-step → step/start → tool/call → tools/execute → tool/result → turn/end`。
5. **B3 研究工具**。当模型调用 `deep_research`，Planner 先提交 3–5 个标题，执行器随后按标题并行启动隔离的研究子 Agent。每名子 Agent 搜索、用本节注册的来源 ID 读取网页，并提交摘要。Writer 等研究任务全部结算后，按章节提交论点和来源 ID。插件核验引用，组装 Markdown。Writer 第一次只返回自由文本时可复用笔记重试一次。
6. **返回与销毁**。工具结果回到父 Agent，模型生成最终答复，DSH 记录 `turn/end`。B1 的临时用量观察随视觉请求结束释放。B2 保留投影所需记录。B3 回收本次子 Agent 的激活句柄和运行状态，取消信号传递给子任务。关闭 profile 时，由 Cordis 处置仍注册的工具和监听器。

插件通过独立目录和 profile 补丁接入。应用层使用工具注册、模型流、步骤钩子、Session 投影、压缩服务和子 Agent 生命周期。构建所需的两个本地 bundle 在 pnpm workspace 注册。复跑命令、插件树和依赖图见[项目 README](README.zh.md)。

| 阶段 | 先决条件 | 结果与后续责任 |
| --- | --- | --- |
| Profile 装载 | Cordis 成功加载对应 bundle 或 patch | B1、B2 挂到步骤钩子。A、B3 的工具进入当前 profile 的注册表。 |
| 模型步骤前 | B1 有新的带图输入、B2 有符合策略的历史材料 | B1 提供可持久化的观察文本。B2 将替换与摘要写入 Session。主模型请求以当前消息投影为准。 |
| 模型调用工具 | 模型选中已注册的 A 或 B3 工具 | A 直接调用搜索提供方。B3 等 Planner 的输出通过校验，才创建研究子 Agent。 |
| B3 聚合与结束 | 各研究任务已完成、失败或取消并结算 | Writer 使用各节摘要和来源 ID。插件汇总有效内容与缺口，再归还工具结果并释放子 Agent 的资源。 |

同一钩子内 B1 与 B2 遵循 Cordis 的加载和注册顺序，插件之间没有硬编码的全局优先级。B3 的规划、分发和聚合有显式先后关系，研究子 Agent 之间可重叠执行。

## AI 编程工具与仓库指引

我使用 Codex 梳理题面、构建可测试的插件和整理验收材料。PowerShell 和 Git 用来核对文件及最终版本，Node.js 与 DSH SDK 用来检查运行路径，Edge 驱动用来跑 B1 的真实 Web 对照。编写时按根目录 `AGENTS.md` 核对扩展点、生命周期、测试和禁止提交凭据的规则。项目根目录的 `CLAUDE.md` 对应同一份根指引。本项目还参考题面指定的 [DSH 架构](../docs/architecture.md)、[Cordis 指南](../docs/cordis-primer.md)和[扩展点手册](../docs/cookbook/extension-cookbook.md)。

## 关键阶段与复盘提示词

以下提示词按各阶段的实际目标、约束和验收条件重新编写，供复现类似任务时使用。它们是示例模板。实际发生的判断、失败与人工纠正记录在后续章节。

### 1. 题面拆解与 A 的最小闭环

```text
阅读项目题面、仓库 AGENTS.md、SAFETY.md 和官方扩展点资料。先用 Git 核实上游基线，并把 A、B1、B2、B3 的需求分别拆成目标、接入点、运行命令、测试和证据要求。保持官方根 README、apps 与 packages 源码与固定基线一致。

从源码启动 Web 并导出有效 profile。开发独立 Cordis 插件，通过工具注册表注册 custom_search_tool，调用配置中的搜索提供方，只返回排序靠前的三条标题、链接和摘要。选择一个时间范围明确的近期问题，从 Web 提交并保存模型完整回答。

为同一回合输出 turn/start、agent/pre-step、step/start、tool/call、tools/execute、tool/result、turn/end。用同一 Session ID 和调用 ID 配对验证。提供无密钥固定响应测试，检查工具注册、结果数和引用。把复跑步骤、完整问题、三条来源、完整回答和日志放入独立任务 A 文档。
```

### 2. B1 的公开图像评测

```text
用 bundle 和 profile patch 接入图片预处理。在 agent/pre-step 处理新上传图片，由可选视觉路由生成观察文本并替换图片块。原问题和描述进入 Session，核对纯文字追问、重启恢复和分叉是否复用描述。

从 ChartQA、TextVQA、AI2D 各确定 20 张不同的公开图片，固定随机种子并保存样本 ID、数据分割、文件哈希及可接受答案。原生组与插件组使用相同的 60 道题、主模型和工具权限，每题使用新 Session。原生组将图片直接交给主模型。插件组先调用指定的视觉模型，再把描述交给主模型。

统计逐题答案、精确匹配、p50/p90、主模型与视觉模型用量及总 token。核对相同 Session 的真实请求日志，包括图片数、描述数和路由。给出各数据集结果、典型误差与样本图。把 Web 正式对照与用于检查扩展点的短程复验明确标注。
```

### 3. B2 的组合验证与诊断

```text
在 agent/pre-step 接入工具结果去重、截断和历史摘要。为全局压缩和策略列表提供配置开关。保留原始 Session 事件，以替换决定和持久化摘要生成模型投影。重启后用相同追问对比系统提示、工具定义、消息顺序和内容。

从 LongBench 英文段落检索公开测试集按目标位置分层选取至少十题，保持原始段落、摘要与标准答案。运行全关、三种单项、三种两两组合及全开。固定每题的首次工具读取批次，其中一部分题在同一步读取两份相同材料。首轮和追问继续使用真实模型。追问阶段关闭取材工具，并检查 Session 中确实没有再次读取。

区分模型答案错误、工具路径不符、输出额度不足和用量缺失。按组统计首轮及追问命中、缓存读取量和占比、未缓存输入及摘要单独用量，至少核验两个证据丢失案例。遇到失败先保留原报告和相关 Session 事件，再改一项条件复跑，说明哪些数据可以放进最终对照表。
```

### 4. B3 的多 Agent 与模型适配

```text
通过独立工具注册 deep_research。Planner 先提交三个到五个互不重复的短标题。为每节启动隔离的研究子 Agent，限制其工具和次数，只允许读取自己搜索返回的来源。Writer 读取各节摘要与经校验的来源 ID，生成带编号引用的 Markdown。记录失败章节，并检查取消、资源清理和有限重试。

对同一道研究题分别执行原生单 Agent 与并行插件路径。比较耗时、全程已计量 token、计量覆盖、去重引用、已成功抓取引用和章节有效性。观察本地 8B 与 DeepSeek Flash 的具体失败阶段。保存 Planner、各子 Agent、Writer 和报告生成的事件流。

分别说明子 Agent 是否真正并行、各节是否成功取材和引用是否支持论点。用原始链接复核技术细节。用量有缺口或引用覆盖不足时，保留观测值和失败判定，不把单次完成当成完整验收。
```

### 5. 最终交付与人工审阅

```text
把结题材料置于独立目录。固定并记录上游基线与可复跑的代码提交。交付项目 README、任务 A 问答、覆盖 B1/B2/B3 的 Word 实验报告和 Workflow。保留官方 README。只提交本项目有效代码、测试与证据。

逐表对照原报告数值，直接展示关键答案、图片和日志。把现场日志捕获、归档证据摘录和示意图分别命名并注明来源。作为链路证据的原始日志直接用文本写入报告，并保留同次捕获的文件。逐页检查 Word 的表格、图片和分页，确认报告、GitHub 版本与测试命令能够互相追溯。
```

## 人机分工

我决定正式选题范围、公开样本规模、B2 组合对照、B3 摘要提示目标和交付格式，并审阅报告中的证据是否能核验。Codex 协助把这些决定落实为插件配置、对照脚本、日志提取和文档。模型结果的准确性与验收状态以测试记录和人工核对为准。

两次人工审阅改变了材料的写法。第一次发现部分结果只能靠跳转查看，之后把 A 的原始问题、三条结果、完整回答和日志直接内嵌。第二次发现 Word 中的截图看起来像重新排版的日志，复核确认旧图采用了归档回放。随后重新运行 B1 和 B2 的关键路径，将同次运行的原始输出逐行放入 Word 和 Markdown，并另存可核对的原始日志文件。

## 失败尝试与复盘

### B2 第一次试跑漏掉重复输入

去重试验需要两次成功的相同工具结果。初版评测在用户消息中要求模型在同一个批次调用两次。以 `lb-04` 的实际 Session 为例，输入在序号 8 写明双读要求，回合只有序号 17 的一次 `tool/call`。这条用例即使答对，仍缺少触发去重所需的第二份结果。

修复时改由评测夹具在首批提交工具调用。目标落在开头、中段、末尾的三个指定样本分别固定双读，其余九题单读。八组都使用同一批次，模型负责生成首轮、摘要与追问。复验看到启用去重的各组都出现三次替换。新评测脚本同时校验计划调用次数、实际次数及各开关对应的策略触发次数。

### B2 第二次试跑的基线输出被截短

固定双读后，全关组的 `lb-04`、`lb-09`、`lb-11` 都以 `max-tokens` 中止，每题仅生成 1 个 token，回答停在 `Paragraph`。原始报告记录的三条输入分别为 39,614、37,110 和 43,383 token。适配器会以估算上下文加安全余量计算可用输出额度。仓库说明、工具声明和两份长原文叠加后，估算把输出压到了 1 个 token。

八组统一改用同一个空白工作目录，减少额外仓库上下文，同时保留原题与完整原文。先单测全关组的双读首轮及追问，确认两次都完成，再复跑整个矩阵。故障轮单独留档，正式表格只统计通过路径检查的一轮。

### B2 第三次试跑的追问重新取证

预期追问只能依赖当前 Session 历史。一次摘要组的 `lb-03` 在追问前已生成 `compaction/summary`，却又在第 2 轮调用了 `read_compression_fixture`。如果把这一答案计入成功，会把重新读取原文的能力算作摘要保留信息的能力。

最终只在首次批次开放取材工具。正式复验逐条核对 96 个 Session 的工具事件和两轮终态，120 次读取全部出现在首次批次，240 次真实模型请求均有输入和缓存计量。首轮与追问的答案继续分别评分。

以下为 B2 三次试跑的实际归档字段。字段从原 Session 事件和评测报告选取。包含一次读取的事件序号、三次输出被截短的读数，以及第 2 轮重新读取的工具事件。

```json
{
  "initialToolCounts": {
    "sessionId": "session-2d3b5e824ee8473eb8150019df9e18ac",
    "requestSeq": 8,
    "requestSubstring": "exactly twice in the same tool-call batch",
    "observedCalls": [
      {
        "seq": 17,
        "turn": 1,
        "step": 1,
        "tool": "read_compression_fixture",
        "args": {
          "id": "lb-04"
        }
      }
    ],
    "turnFinish": "completed"
  },
  "outputBudget": {
    "report": "report-matrix-controlled-20261201-215724-105.json",
    "group": "baseline",
    "failures": [
      {
        "id": "lb-04",
        "sessionId": "session-110aac237c8247238ccc3396ca40ab51",
        "status": "max-tokens",
        "answer": "Paragraph",
        "recordedInput": 39614,
        "recordedOutput": 1
      },
      {
        "id": "lb-09",
        "sessionId": "session-cb9bfb58ce4943e4b6d9f7da4e876ba6",
        "status": "max-tokens",
        "answer": "Paragraph",
        "recordedInput": 37110,
        "recordedOutput": 1
      },
      {
        "id": "lb-11",
        "sessionId": "session-a34d65c5a3a04ef98cac7c519b8c7cbb",
        "status": "max-tokens",
        "answer": "Paragraph",
        "recordedInput": 43383,
        "recordedOutput": 1
      }
    ]
  },
  "followupRefetch": {
    "sessionId": "session-7847bc60aca74fe1bcbed6835520d926",
    "summaryEventSeq": 27,
    "observedCalls": [
      {
        "seq": 16,
        "turn": 1,
        "step": 1,
        "tool": "read_compression_fixture",
        "args": {
          "id": "lb-03"
        }
      },
      {
        "seq": 35,
        "turn": 2,
        "step": 1,
        "tool": "read_compression_fixture",
        "args": {
          "id": "lb-03"
        }
      }
    ]
  }
}
```

#### B2 补录原始日志

关闭组完成首轮和追问，未出现自定义策略事件。开启组三类 `[context-compression]` 事件由 DSH 子进程输出。`[run]` 和 `[verification]` 行由补录脚本标注。这次实跑只验证开关和触发顺序。八组量化结论以完整 LongBench 报告为准。

```text
[run] 2026-12-01T15:09:12.693Z code=f385d9367aa3719793c4eea67f4dceeac9ae4d86 profile=sdk
[run] context compression disabled case=lb-04
[verification] first answer finish=completed answer="Paragraph 1"
[verification] initial fixture reads=2 session=session-a3a0db096f714480b92e2d91cf51b5b4
[verification] follow-up finish=completed answer="Paragraph 1"
[verification] custom compression strategy events=0
[run] context compression enabled case=lb-04
[context-compression] {"sessionId":"session-bbfadf5db8fb40f6b7b19e8c92302c54","turn":1,"step":2,"strategy":"deduplicate","replacements":1}
[context-compression] {"sessionId":"session-bbfadf5db8fb40f6b7b19e8c92302c54","turn":1,"step":2,"strategy":"truncate-tool-results","replacements":1}
[verification] first answer finish=completed answer="Paragraph 1"
[verification] initial fixture reads=2 session=session-bbfadf5db8fb40f6b7b19e8c92302c54
[context-compression] {"sessionId":"session-bbfadf5db8fb40f6b7b19e8c92302c54","turn":2,"step":1,"strategy":"summarize-history","replacements":1}
[verification] follow-up finish=completed answer="Paragraph 1"
```

[失败字段与 Session ID](evidence/workflow-failure-records.json) · [补录输出文件](evidence/B2-live.log) · [完整八组量化记录](../assignment/evidence/b2-longbench-matrix.json)

### B3 在 Planner 和证据覆盖处失败

本地 `Qwen3-VL-8B-Instruct` 的两轮并行对照都在研究开始前中止。第一轮调用了结构化输出工具，但标题夹带长句。父工具返回 `Planner must return 3 to 5 distinct short headings.`。第二轮收紧标题措辞后，Planner 的子回合仍以 `error` 结束，父工具报告 Planner 未完成。两轮的研究子 Agent 数均为 0。这说明当前失败位置在规划输出与校验，不能用这两轮衡量研究阶段的并行能力。

DeepSeek Flash 的后续对照完成大纲、三名研究子 Agent 和 Writer。日志也暴露出新的证据缺口。一致性章节试图请求搜索清单外的版本链接，来源校验拒绝了请求。恢复章节把官方资料中的 `etcdutl` 写成 `etcdctl`，并行组还有一次模型调用缺少用量。因此记录为三阶段完成、完整验收未通过。复盘保留了两类故障，由阶段性事件判定链路完成度，再用抓取和逐条事实核对判定产出。

以下是从本地 8B 两轮归档中提取的 Planner 终态、研究子 Agent 数和父工具错误原文。

```json
[
  {
    "run": "b3-acceptance-20261130-235455",
    "route": "dsh-main/dsh-main",
    "plannerStop": "completed",
    "researchWorkers": 0,
    "toolResult": [
      "Error: Planner must return 3 to 5 distinct short headings."
    ]
  },
  {
    "run": "b3-acceptance-20261130-235702",
    "route": "dsh-main/dsh-main",
    "plannerStop": "error",
    "researchWorkers": 0,
    "toolResult": [
      "Error: Deep research planner did not complete (error)."
    ]
  }
]
```

[本地 8B 两轮指标](evidence/B3-local-8b.json) · [Flash 同题研究事件流](evidence/B3-terminal.log)

### 报告日志的呈现方式经人工审阅调整

旧 Word 图用归档指标和 Session 事件重新排版后截图，难以从图上核对事件序号，也无法复制原文。人工审阅先要求真实运行来源，随后将交付格式明确为直接粘贴原始日志。Word 和 Markdown 现在均以可复制文本呈现。B1、B2 各补录一个公开用例的开关对照。补录数据用于验证扩展点。原有大样本评测数字仍对应各自的完整原报告。

#### B1 补录原始日志

开启组在同一 Session 中依次出现视觉请求、`admission` 转换和主模型请求。`converted=1`、`remainingImages=0`、`captions=1` 记录了插件改写后的输入状态。

```text
[run] 2026-12-01T15:09:05.994Z code=f385d9367aa3719793c4eea67f4dceeac9ae4d86 profile=sdk
[run] image preprocessing disabled case=chartqa-01
[image-preprocess] {"event":"request","stage":"main","sessionId":"session-3863dc1d9d1c4b3fbe52f87547863726","provider":"dsh-main","model":"dsh-main","images":1,"captions":0}
[image-preprocess] {"event":"settled","stage":"main","sessionId":"session-3863dc1d9d1c4b3fbe52f87547863726","provider":"dsh-main","model":"dsh-main","images":1,"captions":0,"elapsedMs":951,"finish":"stop","usage":{"inputTokens":199,"outputTokens":29,"totalTokens":1348,"cacheReadTokens":1120}}
[verification] disabled finish=completed answer="The x-axis represents the academic years, ranging from 2004/05 to 2019/20."
[run] image preprocessing enabled case=chartqa-01
[image-preprocess] {"event":"request","stage":"vision","sessionId":"session-ee817c910876434d84bd45fc2d80935e","provider":"dsh-vision","model":"dsh-vision","images":1,"captions":0}
[image-preprocess] {"event":"settled","stage":"vision","sessionId":"session-ee817c910876434d84bd45fc2d80935e","provider":"dsh-vision","model":"dsh-vision","images":1,"captions":0,"elapsedMs":1046,"finish":"stop","usage":{"inputTokens":483,"outputTokens":29,"totalTokens":560,"cacheReadTokens":48}}
[image-preprocess] {"event":"admission","sessionId":"session-ee817c910876434d84bd45fc2d80935e","turn":1,"step":1,"converted":1,"remainingImages":0}
[image-preprocess] {"event":"request","stage":"main","sessionId":"session-ee817c910876434d84bd45fc2d80935e","provider":"dsh-main","model":"dsh-main","images":0,"captions":1}
[image-preprocess] {"event":"settled","stage":"main","sessionId":"session-ee817c910876434d84bd45fc2d80935e","provider":"dsh-main","model":"dsh-main","images":0,"captions":1,"elapsedMs":926,"finish":"stop","usage":{"inputTokens":328,"outputTokens":29,"totalTokens":965,"cacheReadTokens":608}}
[verification] enabled finish=completed answer="The x-axis represents the academic years, ranging from 2004/05 to 2019/20."
```

[B1 补录输出文件](evidence/B1-live.log)

## 题面演示要求

题面另列演示视频。视频应同屏展示 Web 中提交 Query、输出结果和终端日志，并在相同输入下演示插件开关两种路径。录制时使用只含公开数据的测试 profile，避免展示模型或搜索服务凭据。
