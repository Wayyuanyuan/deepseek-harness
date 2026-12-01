# DeepSeek Harness

[English](README.md) | 中文

DeepSeek Harness（`dsh`）是由 [DeepSeek AI](https://deepseek.com) 开发的开源 agent harness（智能体框架）。

它构建于**一切皆插件**的架构之上，由 [Cordis](https://github.com/cordiverse/cordis) 驱动，其设计参见论文 [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512)。

文档：[https://deepseek-harness.github.io/deepseek-harness/](https://deepseek-harness.github.io/deepseek-harness/)

## DSH 插件作业交付

本项目完成必选 A 和自选 B1、B2。固定的上游提交为 `9c2670d3bce5275e0d1610272958121af87787bb`。实现通过 Cordis 插件和 profile 补丁接入。`packages/` 源码与固定提交一致。

| 项目 | 验收内容 | 运行说明与证据 |
| --- | --- | --- |
| A · 自定义搜索 | Web Agent 调用 `custom_search_tool`，获得三条结果并引用来源。终端记录完整回合。 | [搜索配置](custom-search-plugin/README.zh.md) · [实跑记录](#a-search-turn) |
| B1 · 图片预处理 | 视觉模型生成描述交给主模型，fork 和 resume 复用描述。原生组和插件组回答同一批 15 张图的问题。 | [识图配置](image-preprocess-plugin/README.zh.md) · [15 图对照](assignment/evidence/b1-comparison.json) · [分叉与恢复记录](assignment/evidence/b1-session-reuse.json) |
| B2 · 上下文压缩 | 补丁提供压缩开关。各策略在恢复前后保持模型输入一致，8 组策略运行同一批 14 个任务。 | [压缩配置](context-compression-plugin/README.zh.md) · [14 任务对照](assignment/evidence/b2-comparison.json) |

[源码构建](#run-from-source)完成后，运行 5 项自动检查。检查会启动隔离的 DSH SDK profile，使用固定的模型与搜索响应，无需配置提供方凭据。

```sh
node --test assignment/tests/acceptance.test.js
```

真实服务的复跑步骤和结果见[验收命令](assignment/ACCEPTANCE.md)与[实验报告](assignment/RESULTS.md)。[AI 工作流记录](WORKFLOW.md)整理了使用的工具、关键提示词和判断过程。

B3 作为补充项目实现并行深度研究。6 项固定响应 Web 测试已通过。DeepSeek Flash 实跑生成了三节报告，三名研究 Agent 中有两名成功抓取页面。参见 [B3 测评说明](deep-research-plugin/README.zh.md#b3-evaluation)和[实测结果](assignment/RESULTS.md#b3-supplementary-results)。

<a id="a-search-turn"></a>
## 必选项 A 验收记录

下表列出 2026-11-23（北京时间）Web 实跑第 2 轮的必需事件。终端行号保留事件顺序，已持久化的事件附有 Session 时间戳。

| 终端行号 | 事件 | 时间（UTC+8） | Session 序号 |
| ---: | --- | --- | ---: |
| 20 | `turn/start` | 23:20:03.156 | 23 |
| 22 | `agent/pre-step` | — | — |
| 23 | `step/start` | 23:20:03.218 | 25 |
| 28 | `tool/call` | 23:20:04.113 | 30 |
| 29 | `tools/execute` | — | — |
| 31 | `tool/result` | 23:20:08.206 | 32 |
| 77 | `turn/end` | 23:20:37.643 | 68 |

第 28、29、31 行使用同一个调用 ID，对应本轮第一次成功搜索。两个实时钩子只保留终端行号。[完整终端日志](assignment/evidence/a-turn.log)和[问题、检索结果与回答](assignment/evidence/a-turn.json)均来自这一轮。

### 用户问题

> 请先实际调用 custom_search_tool，查询 2026 年 11 月 16 日至 22 日发布的 LLM 新模型，再根据返回结果回答并附上来源链接。

### 模型回答

以下为验收实跑时的模型原始输出。模型发布信息以厂商公告为准。

<details>
<summary>展开完整原始回答</summary>

```text
已实际调用 `custom_search_tool` 做了几轮检索；以下是 2026 年 11 月 16 日到 22 日这一周（北京时间口径）的主要 LLM 新模型。

## 本周发布的新模型

| 日期 | 模型 | 厂商 | 定位与要点 |
|---|---|---|---|
| 11月16日（周一） | **Qwen4-Max** | 阿里巴巴 | 新一代基座大模型，采用全新稀疏 MoE 架构；面向公众开放访问，此前仅向 Token Plan 订阅者提供预发布版。主打价格优势，据称在基准上超过 Qwen3.8-Max |
| 11月17日（美西时间）/ 18日（北京时间） | **GPT-6.2 Astra**、**GPT-6.2 Sol** | OpenAI | Astra 为旗舰，面向复杂专业项目，强化文档处理、编程、科研、3D 设计；Sol 定位日常通用任务。发布同时下调价格，对标 Claude |
| 11月18日 | **Gemini 4 Neon** | Google | 介于 Hydrogen 与 Carbon 之间：接近 Carbon 的性能、Flash 级速度。定价 $3 / $15 每百万输入/输出 token |

补充细节：
- **Gemini 4 Neon** 让 Gemini 4 家族形成 Argon → Hydrogen → Neon → Carbon 的阶梯；Neon 与 Hydrogen 都支持额外的 `xhigh` 推理档位，而 Carbon 只有 low/medium/high。
- **GPT-6.2** 的命名和双型号策略（旗舰 + 通用）是这周比较明显的产品线调整，且伴随降价，说明竞争焦点仍在性价比。

## 容易被误算进这一周的（其实不在区间内）

- **Gemini 4 Hydrogen**：11月13日全球发布（早于 16 日）。
- **Gemini 4 Carbon**：11月10日 GA，目前仍在半价推广期（$2/$10，11月30日后恢复 $4/$20）。
- **Claude Fable 5.2 / Mythos 5.2**：11月9日发布。

另外，有检索结果提到 **Grok 4.7**，但其模型卡片标注的发布时间为 9 月 21 日；11月16日的 AI 简报只是把它作为当日报道条目，不能算作本周新发布，我没有把它列入上表。

## 来源

- [llm-gemini 0.38（Simon Willison，11月18日）](https://simonwillison.net/2026/Nov/18/llm-gemini/) — Gemini 4 Neon 当日发布
- [llm-gemini 0.38.1（11月20日）](https://simonwillison.net/2026/Nov/20/llm-gemini/) — Neon / Hydrogen 的 `xhigh` 档位
- [eWeek：Gemini 4 Neon vs Carbon/Hydrogen](https://www.eweek.com/news/google-gemini-4-neon-vs-carbon-hydrogen-argon/) — 家族时间线与定价
- [ShiftDelete：Gemini 4 Neon 价格与可用性](https://shiftdelete.net/en/gemini-4-neon)
- [IT for Business：多模型密集发布综述](https://www.itforbusiness.fr/modeles-ia-gpt-6-2-gemini-4-qwen4-cout-par-tache-110040) — Qwen4-Max 11月16日开放访问
- [经济参考报：AI大模型密集上新（11月19日）](http://www.jjckb.cn/20261119/c45560c166ea43aab2bfd8eadfe22908/c.html) — GPT-6.2 Astra/Sol
- [21世纪经济报道（11月18日）](https://www.21jingji.com/article/20261118/herald/85909a213b2052af517ba78505903fb3.html) — GPT-6.2 于当地时间 11月17日发布
- [DeepLearning.AI The Batch（11月18日）](https://www.deeplearning.ai/the-batch/gpt-6-2-astra-sol-cut-prices-to-match-claude) — GPT-6.2 降价与 Qwen4-Max
- [Google 官方博客：Gemini 4 Hydrogen（11月13日）](https://china.googleblog.com/2026/11/gemini-4-hydrogen.html) — 用于排除非本周项
- [Modellix：Gemini 4 Carbon 时间线](https://www.modellix.ai/blog/gemini-4-carbon) — Carbon GA 11月10日

说明：厂商公告的"发布日"常按当地时区计，跨时区会有 1 天出入；上表已尽量标注。搜索结果中未出现这一周内其他主流厂商（Meta、Mistral、DeepSeek）的新模型发布证据。
```

</details>

## 开发者预览

DeepSeek Harness 处于 _开发者预览_ 阶段，正在快速迭代。**未来将出现破坏兼容性的变更。**

运行本项目前，请阅读[安全说明](SAFETY.zh.md)。

<a id="run"></a>

## 运行

### 通过 `npm` 运行

安装 `Node.js`，然后运行：

```sh
npx @deepseek-ai/dsh web
```

该命令默认会在 `http://127.0.0.1:3080` 启动 Web UI，本机启动时还会用默认浏览器打开页面。通过 SSH 启动时只打印宿主机 URL，因为本地转发地址由 SSH 客户端或编辑器持有。传入 `--no-open` 可仅运行服务器而不打开浏览器。详见 [Web UI 指南](docs/user/guide/index.zh.md)。

<a id="run-from-source"></a>

### 从源码运行

打开本次提交的源码检出目录。使用 Node.js 24.9 或更新版本和 pnpm 11.28.5，在仓库根目录构建并启动 Web。

```sh
pnpm install
pnpm run build
pnpm dsh web
```

`pnpm run build` 会准备仓库产物。`pnpm dsh web` 会直接使用这些已构建产物，不会重新构建。

### 本机 Web 插件树

这棵简图采用 Windows 本机导出的 Web 启动配置条目 ID。预设分支列出各自配置的条目。Cordis 在运行时判断条件条目是否挂载。详见[本机导出记录](record_file.md)。

```sh
pnpm dsh --profile web --dump-config
```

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
│   ├── planning
│   │   └── plan-mode
│   └── compaction
│       └── compaction-basic
├── preset-ptc
│   └── tool-executor-ptc
├── preset-minimal
│   └── persistent-shell
│       └── terminal-pwsh
└── preset-cordis
    └── tool-cordis
```

### 插件扩展点

Web 界面和 SDK 进入同一个 Agent 循环。各作业插件按运行说明通过 profile 或补丁挂载。

```mermaid
flowchart TD
    Input["Web or SDK input"] --> Agent["DSH agent loop"]
    Agent --> Pre["agent/pre-step"]
    Vision["B1 · Image preprocessing"] -->|"hooks"| Pre
    Vision -->|"ctx.llm.stream"| VisionModel["Configured vision model"]
    Vision -->|"caption recorded as user/message"| History["Session log"]
    Compression["B2 · Context compression"] -->|"hooks"| Pre
    Compression -->|"replacement and summary events"| History
    Pre --> Request["Model request"]
    History -->|"message projection"| Request
    Request --> Main["Main model"]
    Main -->|"tool call"| Tools["DSH tool registry"]
    Search["A · Custom search"] -->|"ctx.tools.register"| Tools
    Tools -->|"custom_search_tool"| Provider["ctx.web.search · configured search provider"]
    History -->|"session/event"| Logs["A · Terminal turn logger"]
    Pre -->|"agent/pre-step"| Logs
    Tools -->|"tools/execute"| Logs
```

## 社区与支持

- 通过 [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions) 提交反馈或 bug 报告。
- 为你的插件仓库添加 [`dsh-plugin`](https://github.com/topics/dsh-plugin) 话题，便于被发现。
- 欢迎加入 DeepSeek Harness 企微群！扫描下方二维码填写入群问卷，小助手会定期发送入群邀请。

<table>
  <thead>
    <tr>
      <th align="center">入群问卷</th>
      <th align="center">微信公众号</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center"><a href="https://trtgsjkv6r.feishu.cn/share/base/form/shrcnIt5twSVdLGD52KJBckGCgg"><img src="https://cdn.deepseek.com/harness/readme/community-wecom-survey.png" alt="DeepSeek Harness 入群问卷二维码" width="180" height="180"></a></td>
      <td align="center"><img src="https://cdn.deepseek.com/harness/readme/community-wechat-official-account.png" alt="DeepSeek Harness 团队微信公众号二维码" width="180" height="180"></td>
    </tr>
  </tbody>
</table>

## 参与贡献

参见 [CONTRIBUTING.md](CONTRIBUTING.zh.md)。

## 开发

请先阅读[开发指南](docs/development.zh.md)与[架构文档](docs/architecture.zh.md)。

`pnpm run dev:web` 会在一个终端里完成构建、启动，并在源码修改时重建 client bundle；`make help` 列出 Web 与 Desktop 对应的 Make target。完整表格见开发指南的「应用命令」一节。

面向 agent：请遵循 [AGENTS.md](AGENTS.md)。

## 引用

```bibtex
@misc{deepseek-harness2026,
  title={DeepSeek Harness: Everything is a Plugin},
  author={DeepSeek-AI},
  year={2026},
  publisher={GitHub},
  howpublished={\url{https://github.com/deepseek-ai/deepseek-harness}},
}
```

## 许可证

[MIT](LICENSE)

第三方依赖及其许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
