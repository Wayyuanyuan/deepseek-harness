# 任务 A 问答与运行记录

本文件对应题面第 1 页的任务 A。答疑围绕源码启动、插件树、搜索工具和完整回合日志四部分。最后附上 2026-11-23 实跑的原始提问、搜索结果和模型回答。

## 1. 怎样从源码启动 DSH？

使用 Node.js 24.9 或更高版本。进入仓库根目录，依次运行下面三条命令。浏览器打开启动终端提供的地址。运行前阅读 [SAFETY.md](../SAFETY.md)。

```sh
pnpm install
pnpm run build
pnpm dsh web
```

## 2. 怎样导出实际启动的 Web 插件树？

在仓库根目录运行 `pnpm dsh --profile web --dump-config`。本机导出包括 LLM、Session、Agent、JSONL 持久化、Web 服务与各 Agent preset。简图和自定义扩展挂载点见[项目 README](README.zh.md)。--dump-config 导出合并后的配置，条件条目仍由 Cordis 在运行时判断。

## 3. 怎样安装和运行自定义搜索？

首次从默认 Web profile 派生 `custom-search`，将本地搜索 bundle 装进该 profile，再叠加日志插件。已有该 profile 和 bundle 时直接运行最后一条。配置模型和搜索服务时通过本机设置或环境变量提供凭据。

```powershell
pnpm dsh --profile custom-search --from-default-profile web --dump-config
pnpm dsh plugin --profile custom-search add ./custom-search-plugin
pnpm dsh --profile custom-search --patch ./custom-search-plugin/turn-logger.patch.yml
```

## 4. 搜索插件怎么确保回传前三条？

插件通过 `ctx.tools.register` 注册 `custom_search_tool`。它把查询传给 `ctx.web.search`，请求最多 3 条，再按提供方顺序保留前三条。每条以标题、链接和摘要返回。当前三个来源及其回传原文见下方运行记录。

## 5. 怎样确认走了自定义工具并生成回答？

核对同一 Session、同一回合的 `tool/call`、`tools/execute` 和 `tool/result` 是否都对应 `custom_search_tool` 及同一调用 ID。该回合的首个成功调用 ID 是 `call_00_BNtrQ7MGiXM2SAOw72Eg4089`。工具返回三条结果，之后的回答结合来源链接完成了 Query。

## 6. 完整回合应看到哪些事件？

题面至少要求 `turn/start → agent/pre-step → step/start → tool/call → tools/execute → tool/result → turn/end`。本次第 2 轮对应终端第 20、22、23、28、29、31、77 行。两类实时钩子按终端序号定位，持久化事件同时可按 Session 序号检查。

## 7. 对时效性问题怎样作出标准回答？

任务 A 的实跑问题指定了 2026 年 11 月 16 日至 22 日。标准回答先确定日期范围和时区，再实际调用工具，核实厂商、模型与发布日期，将候选项和对应来源列在一起。插件或 SDK 的版本更新要单独区分。对缺少厂商原始公告的候选项，注明证据来自本轮检索和仍待核实的事实。下方模型原答用于核对运行结果，其中关于各模型的说法保留当时输出。

## 8. 如何重复验收？

通过固定响应的 SDK 测试可验证工具注册、三条返回值和来源链接。实跑后可用 `verify-turn.js` 将新导出的终端文本和同一 Session 的日志配对核验。

```powershell
node --test --test-name-pattern '^A:' assignment/tests/acceptance.test.js
node custom-search-plugin/verify-turn.js ./turn-log.txt ./session.v4.jsonl.zstd ./a-turn-report.json
```

## 实跑问题、三条来源及完整回答

### 用户问题

> 请先实际调用 custom_search_tool，查询 2026 年 11 月 16 日至 22 日发布的 LLM 新模型，再根据返回结果回答并附上来源链接。

### 工具返回的三条结果

| 序号 | 标题 | 链接 | 返回摘要 |
| ---: | --- | --- | --- |
| 1 | Release: llm-gemini 0.38 | <https://simonwillison.net/2026/Nov/18/llm-gemini/> | 18th November 2026 Release llm-gemini 0.38 — LLM plugin to access Google's Gemini family of models Today Google introduced Gemini 4 Neon. ... So the lineup now, from most to least expensive, is Carbon, Neon, Hydrogen. |
| 2 | Microsoft, OpenAI, Google, Qwen4, OVHcloud… une moisson de modèles à ne plus savoir qu’en faire - Data / IA | <https://www.itforbusiness.fr/modeles-ia-gpt-6-2-gemini-4-qwen4-cout-par-tache-110040#1> | Google déroule sa gamme Gemini 4 ... Qwen4-Max : Alibaba joue le prix plancher Côté chinois, Alibaba a ouvert le 16 novembre l’accès général à Qwen4-Max, cinq jours après une préversion réservée aux abonnés de son Token Plan. |
| 3 | Release: llm-gemini 0.38.1 | <https://simonwillison.net/2026/Nov/20/llm-gemini/> | 20th November 2026 Release llm-gemini 0.38.1 — LLM plugin to access Google's Gemini family of models Gemini 4 Carbon only supportslow, medium and high reasoning levels - but Gemini 4 Hydrogen and Gemini 4 Neon both have an extra xhigh level. |

### 模型完整回答

以下引文保留实跑时的模型原始输出。发布信息以厂商公告为准。

> 已实际调用 `custom_search_tool` 做了几轮检索；以下是 2026 年 11 月 16 日到 22 日这一周（北京时间口径）的主要 LLM 新模型。
>
> ## 本周发布的新模型
>
> | 日期 | 模型 | 厂商 | 定位与要点 |
> |---|---|---|---|
> | 11月16日（周一） | **Qwen4-Max** | 阿里巴巴 | 新一代基座大模型，采用全新稀疏 MoE 架构；面向公众开放访问，此前仅向 Token Plan 订阅者提供预发布版。主打价格优势，据称在基准上超过 Qwen3.8-Max |
> | 11月17日（美西时间）/ 18日（北京时间） | **GPT-6.2 Astra**、**GPT-6.2 Sol** | OpenAI | Astra 为旗舰，面向复杂专业项目，强化文档处理、编程、科研、3D 设计；Sol 定位日常通用任务。发布同时下调价格，对标 Claude |
> | 11月18日 | **Gemini 4 Neon** | Google | 介于 Hydrogen 与 Carbon 之间：接近 Carbon 的性能、Flash 级速度。定价 $3 / $15 每百万输入/输出 token |
>
> 补充细节：
> - **Gemini 4 Neon** 让 Gemini 4 家族形成 Argon → Hydrogen → Neon → Carbon 的阶梯；Neon 与 Hydrogen 都支持额外的 `xhigh` 推理档位，而 Carbon 只有 low/medium/high。
> - **GPT-6.2** 的命名和双型号策略（旗舰 + 通用）是这周比较明显的产品线调整，且伴随降价，说明竞争焦点仍在性价比。
>
> ## 容易被误算进这一周的（其实不在区间内）
>
> - **Gemini 4 Hydrogen**：11月13日全球发布（早于 16 日）。
> - **Gemini 4 Carbon**：11月10日 GA，目前仍在半价推广期（$2/$10，11月30日后恢复 $4/$20）。
> - **Claude Fable 5.2 / Mythos 5.2**：11月9日发布。
>
> 另外，有检索结果提到 **Grok 4.7**，但其模型卡片标注的发布时间为 9 月 21 日；11月16日的 AI 简报只是把它作为当日报道条目，不能算作本周新发布，我没有把它列入上表。
>
> ## 来源
>
> - [llm-gemini 0.38（Simon Willison，11月18日）](https://simonwillison.net/2026/Nov/18/llm-gemini/) — Gemini 4 Neon 当日发布
> - [llm-gemini 0.38.1（11月20日）](https://simonwillison.net/2026/Nov/20/llm-gemini/) — Neon / Hydrogen 的 `xhigh` 档位
> - [eWeek：Gemini 4 Neon vs Carbon/Hydrogen](https://www.eweek.com/news/google-gemini-4-neon-vs-carbon-hydrogen-argon/) — 家族时间线与定价
> - [ShiftDelete：Gemini 4 Neon 价格与可用性](https://shiftdelete.net/en/gemini-4-neon)
> - [IT for Business：多模型密集发布综述](https://www.itforbusiness.fr/modeles-ia-gpt-6-2-gemini-4-qwen4-cout-par-tache-110040) — Qwen4-Max 11月16日开放访问
> - [经济参考报：AI大模型密集上新（11月19日）](http://www.jjckb.cn/20261119/c45560c166ea43aab2bfd8eadfe22908/c.html) — GPT-6.2 Astra/Sol
> - [21世纪经济报道（11月18日）](https://www.21jingji.com/article/20261118/herald/85909a213b2052af517ba78505903fb3.html) — GPT-6.2 于当地时间 11月17日发布
> - [DeepLearning.AI The Batch（11月18日）](https://www.deeplearning.ai/the-batch/gpt-6-2-astra-sol-cut-prices-to-match-claude) — GPT-6.2 降价与 Qwen4-Max
> - [Google 官方博客：Gemini 4 Hydrogen（11月13日）](https://china.googleblog.com/2026/11/gemini-4-hydrogen.html) — 用于排除非本周项
> - [Modellix：Gemini 4 Carbon 时间线](https://www.modellix.ai/blog/gemini-4-carbon) — Carbon GA 11月10日
>
> 说明：厂商公告的"发布日"常按当地时区计，跨时区会有 1 天出入；上表已尽量标注。搜索结果中未出现这一周内其他主流厂商（Meta、Mistral、DeepSeek）的新模型发布证据。

## 本轮终端事件记录

```text
[turn-log] {"line":20,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"turn/start","seq":23}
[turn-log] {"line":21,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"agent/inbox/spliced","seq":24}
[turn-log] {"line":22,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"agent/pre-step","step":1}
[turn-log] {"line":23,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"step/start","seq":25,"step":1}
[turn-log] {"line":24,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"user/message","seq":26}
[turn-log] {"line":25,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"user/message","seq":27}
[turn-log] {"line":26,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"session-log-deepseek/delivery-accepted","seq":28}
[turn-log] {"line":27,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"assistant/message","seq":29,"step":1}
[turn-log] {"line":28,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tool/call","seq":30,"step":1,"tool":"custom_search_tool","callId":"call_00_BNtrQ7MGiXM2SAOw72Eg4089"}
[turn-log] {"line":29,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tools/execute","tool":"custom_search_tool","callId":"call_00_BNtrQ7MGiXM2SAOw72Eg4089","rootCallId":"call_00_BNtrQ7MGiXM2SAOw72Eg4089"}
[turn-log] {"line":30,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"web/deepseek-search-llm-request","seq":31}
[turn-log] {"line":31,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tool/result","seq":32,"step":1,"callId":"call_00_BNtrQ7MGiXM2SAOw72Eg4089","isError":false}
[turn-log] {"line":32,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"step/end","seq":33,"step":1}
[turn-log] {"line":33,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"agent/pre-step","step":2}
[turn-log] {"line":34,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"step/start","seq":34,"step":2}
[turn-log] {"line":35,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"session-log-deepseek/delivery-accepted","seq":35}
[turn-log] {"line":36,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"assistant/message","seq":36,"step":2}
[turn-log] {"line":37,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tool/call","seq":37,"step":2,"tool":"custom_search_tool","callId":"call_00_a2YWtDAjpykuyb325s2r7754"}
[turn-log] {"line":38,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tools/execute","tool":"custom_search_tool","callId":"call_00_a2YWtDAjpykuyb325s2r7754","rootCallId":"call_00_a2YWtDAjpykuyb325s2r7754"}
[turn-log] {"line":39,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tool/call","seq":38,"step":2,"tool":"custom_search_tool","callId":"call_01_jrgdAuETv5LYLZ2abMJY3085"}
[turn-log] {"line":40,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tools/execute","tool":"custom_search_tool","callId":"call_01_jrgdAuETv5LYLZ2abMJY3085","rootCallId":"call_01_jrgdAuETv5LYLZ2abMJY3085"}
[turn-log] {"line":41,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"web/deepseek-search-llm-request","seq":39}
[turn-log] {"line":42,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"web/deepseek-search-llm-request","seq":40}
[turn-log] {"line":43,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tool/result","seq":41,"step":2,"callId":"call_00_a2YWtDAjpykuyb325s2r7754","isError":false}
[turn-log] {"line":44,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tool/result","seq":42,"step":2,"callId":"call_01_jrgdAuETv5LYLZ2abMJY3085","isError":false}
[turn-log] {"line":45,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"step/end","seq":43,"step":2}
[turn-log] {"line":46,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"agent/pre-step","step":3}
[turn-log] {"line":47,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"step/start","seq":44,"step":3}
[turn-log] {"line":48,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"session-log-deepseek/delivery-accepted","seq":45}
[turn-log] {"line":49,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"assistant/message","seq":46,"step":3}
[turn-log] {"line":50,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tool/call","seq":47,"step":3,"tool":"custom_search_tool","callId":"call_00_dUus7MCzTuy4G0dyxizA7314"}
[turn-log] {"line":51,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tools/execute","tool":"custom_search_tool","callId":"call_00_dUus7MCzTuy4G0dyxizA7314","rootCallId":"call_00_dUus7MCzTuy4G0dyxizA7314"}
[turn-log] {"line":52,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tool/call","seq":48,"step":3,"tool":"custom_search_tool","callId":"call_01_YTAKEeezpzeOi6AQ19qS8949"}
[turn-log] {"line":53,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tools/execute","tool":"custom_search_tool","callId":"call_01_YTAKEeezpzeOi6AQ19qS8949","rootCallId":"call_01_YTAKEeezpzeOi6AQ19qS8949"}
[turn-log] {"line":54,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"web/deepseek-search-llm-request","seq":49}
[turn-log] {"line":55,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"web/deepseek-search-llm-request","seq":50}
[turn-log] {"line":56,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tool/result","seq":51,"step":3,"callId":"call_00_dUus7MCzTuy4G0dyxizA7314","isError":false}
[turn-log] {"line":57,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tool/result","seq":52,"step":3,"callId":"call_01_YTAKEeezpzeOi6AQ19qS8949","isError":false}
[turn-log] {"line":58,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"step/end","seq":53,"step":3}
[turn-log] {"line":59,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"agent/pre-step","step":4}
[turn-log] {"line":60,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"step/start","seq":54,"step":4}
[turn-log] {"line":61,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"session-log-deepseek/delivery-accepted","seq":55}
[turn-log] {"line":62,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"assistant/message","seq":56,"step":4}
[turn-log] {"line":63,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tool/call","seq":57,"step":4,"tool":"custom_search_tool","callId":"call_00_M9iOnXvhFbyCkDPssHXm9274"}
[turn-log] {"line":64,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tools/execute","tool":"custom_search_tool","callId":"call_00_M9iOnXvhFbyCkDPssHXm9274","rootCallId":"call_00_M9iOnXvhFbyCkDPssHXm9274"}
[turn-log] {"line":65,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tool/call","seq":58,"step":4,"tool":"custom_search_tool","callId":"call_01_lImR7fpDsD8hNuawJPze5137"}
[turn-log] {"line":66,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tools/execute","tool":"custom_search_tool","callId":"call_01_lImR7fpDsD8hNuawJPze5137","rootCallId":"call_01_lImR7fpDsD8hNuawJPze5137"}
[turn-log] {"line":67,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"web/deepseek-search-llm-request","seq":59}
[turn-log] {"line":68,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"web/deepseek-search-llm-request","seq":60}
[turn-log] {"line":69,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tool/result","seq":61,"step":4,"callId":"call_00_M9iOnXvhFbyCkDPssHXm9274","isError":false}
[turn-log] {"line":70,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"tool/result","seq":62,"step":4,"callId":"call_01_lImR7fpDsD8hNuawJPze5137","isError":false}
[turn-log] {"line":71,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"step/end","seq":63,"step":4}
[turn-log] {"line":72,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"agent/pre-step","step":5}
[turn-log] {"line":73,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"step/start","seq":64,"step":5}
[turn-log] {"line":74,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"session-log-deepseek/delivery-accepted","seq":65}
[turn-log] {"line":75,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"assistant/message","seq":66,"step":5}
[turn-log] {"line":76,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"step/end","seq":67,"step":5}
[turn-log] {"line":77,"sessionId":"session-c19a0253-ff6d-4a3b-803a-3c9d93d0a6c6","turn":2,"type":"turn/end","seq":68,"reason":"completed"}
```
