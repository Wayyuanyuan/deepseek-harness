# DeepSeek Harness

English | [中文](README.zh.md)

DeepSeek Harness (`dsh`) is an open-source agent harness developed by [DeepSeek AI](https://deepseek.com).

It is built on an **everything-is-a-plugin** architecture and powered by [Cordis](https://github.com/cordiverse/cordis), whose design is described in [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512).

Documentation: [https://deepseek-harness.github.io/deepseek-harness/](https://deepseek-harness.github.io/deepseek-harness/)

## Plugin assignment submission

This submission implements mandatory item A and selected items B1 and B2. The pinned upstream commit is `9c2670d3bce5275e0d1610272958121af87787bb`. The implementations are Cordis plugins and profile overlays. The `packages/` source tree matches the pinned commit.

| Item | What to verify | Run guide and evidence |
| --- | --- | --- |
| A · Custom search | The Web agent calls `custom_search_tool`, receives three results, and cites a source. The terminal records the complete turn. | [Search setup](custom-search-plugin/README.md) · [Recorded search turn](#a-search-turn) |
| B1 · Image preprocessing | The vision model generates a caption for the main model. Fork and resume reuse it. The native and plugin groups answer the same 15 image questions. | [Image setup](image-preprocess-plugin/README.md) · [15-image comparison](assignment/evidence/b1-comparison.json) · [Fork and resume record](assignment/evidence/b1-session-reuse.json) |
| B2 · Context compression | An overlay switches compression on and off. Each strategy preserves the model input across resume. Eight variants run the same 14 tasks. | [Compression setup](context-compression-plugin/README.md) · [14-task comparison](assignment/evidence/b2-comparison.json) |

After the [source build](#run-from-source), run the five automated checks. They launch an isolated DSH SDK profile with fixed model and search responses, so they require no provider credentials.

```sh
node --test assignment/tests/acceptance.test.js
```

For real-provider runs, see the [acceptance commands](assignment/ACCEPTANCE.md) and [experiment report](assignment/RESULTS.md). The [AI workflow record](WORKFLOW.md) documents the tools, key prompts, and review decisions.

Supplementary B3 implements parallel deep research. Six fixed-response Web tests pass. DeepSeek Flash produced a three-section report, with successful page fetches from two of the three research Agents. See the [B3 run guide](deep-research-plugin/README.md#b3-evaluation) and [measured results](assignment/RESULTS.md#b3-supplementary-results).

<a id="a-search-turn"></a>
## A · Search turn record

The table shows the required events from Web turn 2 on 2026-11-23 (UTC+8). Terminal line numbers preserve event order. Persisted events have Session timestamps.

| Terminal line | Event | Time (UTC+8) | Session seq |
| ---: | --- | --- | ---: |
| 20 | `turn/start` | 23:20:03.156 | 23 |
| 22 | `agent/pre-step` | — | — |
| 23 | `step/start` | 23:20:03.218 | 25 |
| 28 | `tool/call` | 23:20:04.113 | 30 |
| 29 | `tools/execute` | — | — |
| 31 | `tool/result` | 23:20:08.206 | 32 |
| 77 | `turn/end` | 23:20:37.643 | 68 |

Lines 28, 29, and 31 share the call ID for the first successful search. The two live hooks have terminal line numbers only. The [complete terminal log](assignment/evidence/a-turn.log) and [query, search results, and answer](assignment/evidence/a-turn.json) cover the same turn.

### User question

> 请先实际调用 custom_search_tool，查询 2026 年 11 月 16 日至 22 日发布的 LLM 新模型，再根据返回结果回答并附上来源链接。

### Recorded answer

This is the original model output from the test run. Consult the vendors’ announcements for release information.

<details>
<summary>Show the full original answer</summary>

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

## Developer preview

DeepSeek Harness is in _developer preview_ and iterating rapidly. **THERE WILL BE COMPATIBILITY-BREAKING CHANGES.**

Review the [safety notice](SAFETY.md) before running the project.

## Run

### Run from `npm`

Install `Node.js`, then run:

```sh
npx @deepseek-ai/dsh web
```

The command starts the Web UI at `http://127.0.0.1:3080` by default and opens it in the default browser for a local launch. An SSH launch only prints the host URL because the SSH client or editor owns the local forwarded address. Pass `--no-open` to run the server without opening a browser. See [Web UI guide](docs/user/guide/index.md).

### Run from source

Open a checkout of this submission. Use Node.js 24.9 or later and pnpm 11.28.5. Build and start Web from the repository root.

```sh
pnpm install
pnpm run build
pnpm dsh web
```

`pnpm run build` prepares the repository artifacts. `pnpm dsh web` uses those built artifacts without rebuilding.

### Local Web plugin tree

This simplified tree shows entry IDs from the Web startup configuration exported on a Windows checkout. Preset branches show the entries configured for those presets. Cordis evaluates conditional entries at runtime. See the [local export record](record_file.md).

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

### Plugin extension points

The Web interface and SDK enter the same agent loop. Each assignment plugin is mounted by the profile or overlay in its run guide.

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

## Community and support

- Submit feedback or bug reports through [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions).
- Add the [`dsh-plugin`](https://github.com/topics/dsh-plugin) topic to your plugin repository for discoverability.
- Join <a href="https://discord.gg/4MrtZUhpxg">DeepSeek Harness Discord community</a>.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Development

Start with the [development guide](docs/development.md) and [architecture documentation](docs/architecture.md).

`pnpm run dev:web` builds, serves, and rebuilds client bundles on source edits in one terminal, and `make help` lists the matching Make targets for Web and Desktop; the guide's application commands section owns the full table.

For agents, follow [AGENTS.md](AGENTS.md).

## Citation

```bibtex
@misc{deepseek-harness2026,
  title={DeepSeek Harness: Everything is a Plugin},
  author={DeepSeek-AI},
  year={2026},
  publisher={GitHub},
  howpublished={\url{https://github.com/deepseek-ai/deepseek-harness}},
}
```

## License

[MIT](LICENSE)

Third-party dependencies and their licenses are disclosed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
