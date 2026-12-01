# DSH 插件对照实验报告

实验测量 B1 图片预处理和 B2 上下文压缩对回答、延迟和模型用量的影响。B3 并行深度研究作为补充记录。复跑命令见[验收说明](ACCEPTANCE.md)。

## B1 图片预处理

### 公开数据集 60 图对照

2026-12-01 在真实 DSH Web profile 中运行。使用固定种子 20261201 从三个来源各取 20 张不同的原图，每图一道题。三种来源交错排列，原生组和插件组各用相同清单跑 60 个新 Session。两组使用同一个主模型，插件组先用视觉模型转成文字描述。两组均关闭图片读取、Shell 和工作目录工具。p50/p90 按从点击发送到回合结束的时间计算，包含模型调用和 SSH 转发。

| 数据集 | 使用的数据分割 | 抽样方式 |
| --- | --- | --- |
| ChartQA | 测试集 | 人工标注和自动生成各 10 题，图片互不重复。 [发布数据](https://huggingface.co/datasets/ahmed-masry/ChartQA) |
| TextVQA | v0.5.1 验证集 | 从 Open Images 下载 20 张不同的原图，保留一道题的多人标注答案。 [官方数据](https://textvqa.org/download/) |
| AI2D | LMMs-Lab 打包的测试集 | 从 20 个不同的示意图各选一道四选一题，按 A–D 作答。 [公开数据](https://huggingface.co/datasets/lmms-lab-encoder/ai2d) |

主表使用 NFKC、空白和大小写归一化后的精确匹配。TextVQA 命中任一公布的非空参考答案即计为正确，AI2D 按选项字母计分。ChartQA 另算数值相对误差不超过 5% 的得分，原生为 8/20，插件为 10/20。 [ChartQA 评分方法](https://aclanthology.org/2022.findings-acl.177.pdf#page=7)

| 组别 | 精确匹配 | 运行失败 | 路径核验 | p50 / p90（ms） | 主模型 token | 视觉模型 token | 总 token |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 原生 | 40/60（66.7%） | 0 | 60/60 | 610 / 869 | 36,079 | 0 | 36,079 |
| 插件 | 36/60（60.0%） | 0 | 60/60 | 729 / 960 | 11,068 | 33,865 | 44,933 |

| 数据集 | 原生答对 | 插件答对 | 原生 p50 / p90（ms） | 插件 p50 / p90（ms） | 原生总 token | 插件总 token |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ChartQA | 8/20（40.0%） | 9/20（45.0%） | 688 / 869 | 777 / 1,023 | 11,937 | 14,855 |
| TextVQA | 18/20（90.0%） | 15/20（75.0%） | 596 / 712 | 736 / 960 | 12,088 | 14,747 |
| AI2D | 14/20（70.0%） | 12/20（60.0%） | 579 / 906 | 599 / 948 | 12,054 | 15,331 |

本轮两组均无运行失败，120 条请求路径通过核验，180 次模型调用都有用量记录。插件在 ChartQA 的精确匹配中多答对 1 题，在 TextVQA 和 AI2D 分别少答对 3 题和 2 题。加入视觉调用后，插件组总 token 增加 24.5%，p50 增加 119 ms，p90 增加 91 ms。

[逐题指标和来源编号](evidence/b1-public-60-summary.json)

### 30 图分难度对照

在 2026-12-01 的扩展对照中，两组通过真实 DSH Web 使用同一批 30 张合成图，每题使用新 Session。基础、中等、困难各 10 张。基础题从字段卡片或单系列图表提取信息，中等题跨行计算发票净额或比较两天的图表合计，困难题按多个条件汇总超时分钟或推算最早到达的换乘组合。

原生组把图片直接交给 `dsh-main`。插件组由 `dsh-vision` 生成描述，再交给同一个主模型。两组都关闭图片读取、Shell 和工作目录工具，日志核验没有工具调用。Web 脚本先跑完原生组，再跑插件组。精确匹配使用相同的 NFKC、空白和大小写归一化规则。p50 和 p90 从点击发送到记录回合结束，包含模型服务和 SSH 转发。

| 组别 | 精确匹配 | 运行失败 | 路径核验 | p50（ms） | p90（ms） | 主模型 token | 视觉模型 token | 总 token |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 原生 | 11/30（36.7%） | 0 | 30/30 | 625 | 787 | 18,036 | 0 | 18,036 |
| 插件 | 10/30（33.3%） | 0 | 30/30 | 860 | 1064 | 5,540 | 16,901 | 22,441 |

| 难度 | 原生答对 | 插件答对 | 原生 p50 / p90（ms） | 插件 p50 / p90（ms） | 原生总 token | 插件总 token |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 基础 | 10/10 | 10/10 | 657 / 833 | 900 / 1078 | 5,912 | 7,260 |
| 中等 | 0/10 | 0/10 | 622 / 649 | 716 / 1064 | 6,016 | 7,456 |
| 困难 | 1/10 | 0/10 | 625 / 697 | 887 / 975 | 6,108 | 7,725 |

两组的基础题均全对，中等题均未答对，原生组在困难题多答对 1 题。插件使主模型 token 减少 69.3%，加上视觉调用后总 token 增加 24.4%，p50 增加 235 ms，p90 增加 277 ms。两组共 90 次模型调用均有用量记录。

例如，`intermediate-02` 要先汇总周二和周四再求实际与目标差值，标准答案为 22，原生组答 11，插件组答 12。`advanced-06` 要同时满足出发时间和 11 分钟换乘间隔，最早 09:25 到达，原生组答 09:25，插件组答 08:40。

[30 图题库](../image-preprocess-plugin/challenge-cases/cases.json) · [逐题实测数据](evidence/b1-challenge-comparison.json)

### 原始 15 图对照

在隔离的 Web profile 中，使用 `dsh-main` 回答同一批 15 道图片题。原生组直接把图交给主模型，插件组先由 `dsh-vision` 生成描述。每题使用一个新会话，两组均关闭 `read_image`，避免单图模型收到同一上传图的重复输入。按清单中的可接受答案做精确匹配，匹配前使用 Unicode NFKC 并统一空白和大小写。延迟从点击发送到记录回合结束，包含模型服务与 SSH 转发耗时。

| 组别 | 精确匹配 | 运行失败 | p50（ms） | p90（ms） | 主模型 token | 视觉模型 token | 合计 token |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 原生 | 15/15 | 0 | 660 | 759 | 13,790 | 0 | 13,790 |
| 插件 | 15/15 | 0 | 971 | 1,257 | 7,635 | 8,090 | 15,725 |

两组各有 15/15 条请求路径通过核验。插件组的主模型用量下降，加入视觉模型调用后，总用量和端到端延迟上升。在另一次会话验证中，图片描述写入原会话，重启恢复和分叉都复用这条描述，纯文字追问只调用主模型。 [逐题数据](evidence/b1-comparison.json) · [会话复用记录](evidence/b1-session-reuse.json)

### B1 补录原始日志

以下是 SDK 实际运行捕获的逐行输出。同一个公开图片在关闭和开启两种模式各运行一次。此补录用于核验请求路径。60 图正式对照仍使用原 Web 评测。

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

## B2 上下文压缩

### LongBench 公开对照

2026-12-01 使用公开 LongBench 英文段落检索测试集 `passage_retrieval_en`。从 200 条公开记录中按固定规则选出 12 题，其中目标段落完整地位于保留的前 4,096 字符、待截断中段和保留的末 1,024 字符各四题。使用原始段落、摘要和标准段落编号。本轮计分基于该公开子集在 DSH 工具调用场景下的精确匹配。 [LongBench 数据集](https://huggingface.co/datasets/zai-org/LongBench)

三组使用同一个 SDK profile 和 `dsh-main`，每题每组开一个新 Session，轮换组别运行顺序。工具返回完整原文，三组关闭默认工具结果外置及自动压缩。首轮读一次工具，随后在同一会话追问。表中总输入包含工具调用请求、作答、追问和实际产生的摘要请求。缓存读取占比为 vLLM 报告的缓存读取 token 除以总输入 token。

| 组别 | 总输入 token | 未缓存输入 token | 缓存读取 token | 缓存读取占比 | 首轮成功 | 追问成功 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 全关 | 876,662 | 184,358 | 692,304 | 78.97% | 12/12 | 12/12 |
| 仅截断 | 599,474 | 45,858 | 553,616 | 92.35% | 8/12 | 8/12 |
| 全开 | 717,916 | 55,740 | 662,176 | 92.24% | 8/12 | 7/12 |

仅截断的总输入减少 31.62%，全开减少 18.11%。两组的缓存读取占比上升，实际读取的缓存 token 均减少，未缓存输入也减少。同一会话追问的缓存读取占比在全关和仅截断组分别为 99.22% 和 98.67%。仅截断的追问主要复用了更短的前缀。缓存由同一服务共享，表中占比反映本轮运行顺序下的实测。

全开组发起了 12 次历史摘要请求，合计输入 208,836 token。摘要缩短了追问作答的上下文，同时增加了单独的摘要调用，因此全开比仅截断多消耗 118,442 输入 token。每题在真实评测中只读取一次，去重未触发。三组共 120 次模型调用均有完整输入与缓存读数，36 条任务路径通过核验。

仅截断保留头尾，四条中段目标段落均被整段替换为截断标记。全关组四题都检索到正确编号，仅截断后四题都返回 `UNKNOWN`。目标段落位于保留头尾的其余八题，截断组首轮和追问均答对。

| 用例 | 被移除的完整目标段落 | 全关首轮 | 仅截断首轮 |
| --- | ---: | ---: | ---: |
| `lb-02` | Paragraph 24 | Paragraph 24 | `UNKNOWN` |
| `lb-05` | Paragraph 25 | Paragraph 25 | `UNKNOWN` |
| `lb-08` | Paragraph 23 | Paragraph 23 | `UNKNOWN` |
| `lb-11` | Paragraph 20 | Paragraph 20 | `UNKNOWN` |

摘要还有一例独立的信息损失。`lb-07` 的目标段落为 `Paragraph 2`，截断后仍在首轮投影中，三组首轮均答对。全开组的持久化摘要替换了含有该段落的工具结果，摘要里没有保留正确编号，追问改答 `Paragraph 7`。仅截断组的追问仍答对。

原始工具事件保留在 Session 日志中。去重和截断由原始事件及记录的替换决定投影，历史摘要生成后以事件保存。使用同一条 LongBench 中段题验证三种策略，重启前后系统提示、工具定义和有序消息内容一致，恢复时复用已保存的压缩结果。去重测试重复读取同一条材料，以覆盖重复内容。

[公开评测及日志核验证据](evidence/b2-longbench-comparison.json)

### LongBench 八组策略组合

八组沿用同一批 12 道 LongBench 题，使用同一个空白工作目录和 `dsh-main`。开头、中段、末尾各取原文最短的一题，分别是 `lb-04`、`lb-11` 和 `lb-09`。评测插件在同一批次中为三题分别发出两条相同的读取调用，其余九题各读一次。读取工具仅在初次读取时可用。首轮、追问和摘要均由真实模型生成，表中的 token 计入这些模型请求。每组每题使用新会话，同一服务共享缓存。三组单读对照和八组组合对照采用各自的全关组作为比较基线。

| 策略 | 总输入 token | 未缓存输入 token | 缓存读取 token | 缓存读取占比 | 首轮成功 | 追问成功 | 去重 / 截断 / 摘要触发次数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 全关 | 409,887 | 195,759 | 214,128 | 52.24% | 12/12 | 12/12 | 0 / 0 / 0 |
| 仅去重 | 337,101 | 158,861 | 178,240 | 52.87% | 12/12 | 12/12 | 3 / 0 / 0 |
| 仅截断 | 68,969 | 24,745 | 44,224 | 64.12% | 8/12 | 8/12 | 0 / 15 / 0 |
| 仅摘要 | 428,954 | 200,330 | 228,624 | 53.30% | 12/12 | 11/12 | 0 / 0 / 12 |
| 去重 + 截断 | 59,913 | 19,785 | 40,128 | 66.98% | 8/12 | 8/12 | 3 / 12 / 0 |
| 去重 + 摘要 | 356,226 | 167,170 | 189,056 | 53.07% | 12/12 | 12/12 | 3 / 0 / 12 |
| 截断 + 摘要 | 88,162 | 33,170 | 54,992 | 62.38% | 8/12 | 8/12 | 0 / 15 / 12 |
| 三项全开 | 78,953 | 20,857 | 58,096 | 73.58% | 8/12 | 8/12 | 3 / 12 / 12 |

仅去重的首轮和追问均保持 12/12，总输入减少 17.76%。三个重复读取用例合计少用 72,786 个输入 token。去重加截断的总输入最低，减少 85.38%。四个启用截断的组都移除了 `lb-02` 的 Paragraph 24、`lb-05` 的 Paragraph 25、`lb-08` 的 Paragraph 23 和 `lb-11` 的 Paragraph 20，四题的首轮和追问均返回 `UNKNOWN`。

三项全开比去重加截断多用 19,040 个输入 token，首轮和追问均为 8/12。全开的缓存读取占比从全关的 52.24% 升至 73.58%，缓存读取量从 214,128 降至 58,096 token，未缓存输入也下降。截断缩短了后续请求复用的前缀，降低了总输入和缓存读取量。

仅摘要组首轮 12/12，追问 11/12。`lb-02` 首轮答出 Paragraph 24，持久化摘要省略了该目标段落及其编号，追问返回 `UNKNOWN`。去重加摘要组两轮均为 12/12，比仅去重多用 19,125 个输入 token。

96 条用例路径通过核验，240 次真实模型请求均有输入和缓存读数。Session 日志确认 120 次工具调用全部发生在初次读取批次。

[八组逐请求用量与会话记录](evidence/b2-longbench-matrix.json)

### 自建 14 题对照

使用 SDK profile 和 `dsh-main`，对 14 个固定任务运行 8 组配置。每题每组使用一个新会话，轮换配置执行顺序。按任务的精确答案给分，并记录同一会话追问的成功率。输入 token 采用提供方用量，包含摘要请求。缓存读取占比为缓存读取 token 除以总输入 token。

| 策略 | 总输入 token | 未缓存输入 token | 缓存读取占比 | 首轮成功 | 追问成功 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 全关 | 970,992 | 157,152 | 83.82% | 13/14 | 13/14 |
| 仅去重 | 936,790 | 132,646 | 85.84% | 13/14 | 13/14 |
| 仅截断 | 754,069 | 47,861 | 93.65% | 12/14 | 12/14 |
| 仅摘要 | 1,107,440 | 160,144 | 85.54% | 13/14 | 13/14 |
| 全开 | 890,563 | 57,779 | 93.51% | 12/14 | 12/14 |
| 全开去掉去重 | 890,505 | 57,577 | 93.53% | 12/14 | 12/14 |
| 全开去掉截断 | 1,073,117 | 135,741 | 87.35% | 13/14 | 13/14 |
| 全开去掉摘要 | 754,069 | 41,365 | 94.51% | 12/14 | 12/14 |

全开减少了总输入和未缓存输入，缓存读取占比提高，任务成功数减少一题。仅摘要时，额外摘要调用使总输入高于全关组。缓存数值受请求前缀、执行顺序和服务端缓存状态影响，表格记录本轮实测。三种策略各自的恢复一致性可通过[无密钥检查](ACCEPTANCE.md#无密钥检查)复跑。 [逐题数据与策略差值](evidence/b2-comparison.json)

| 信息损失案例 | 截断移除的信息 | 全关回答 | 仅截断回答 |
| --- | --- | --- | --- |
| `failure-code` | 中段唯一错误码 `X47-BRIDGE` | `X47-BRIDGE` | `UNKNOWN` |
| `effective-timeout` | 中段的 93 秒覆盖值，原结果开头的 30 秒默认值仍在 | `93` | `30 seconds` |

<a id="b3-supplementary-results"></a>
### B2 补录原始日志

以下是 LongBench 的 `lb-04` 在关闭和三项开启时的实跑输出。每组初次读取同一材料两次。两组的首轮和追问均完成。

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

## B3 并行深度研究补充验证

**B3 功能已实现。** 6 项固定响应 Web 测试通过，覆盖子 Agent 并行与输入隔离、来源 ID 校验、引用生成和 Writer 单次重试。2026-12-01 的实跑也生成了包含三个章节和八条参考链接的 Markdown 报告。 [B3 测评说明](../deep-research-plugin/README.zh.md#b3-evaluation)

最新一轮在 `custom-search` Web profile 中使用 `deepseek-official/deepseek-flash`，两组各用一个新建的标准模式 Session，回答同一个 etcd 与 Consul 对照问题。单 Agent 组直接搜索和抓取，并行组调用 `deep_research`。耗时从提交到回合结束计算，并行用量包含父 Agent、Planner、研究子 Agent 和 Writer。 [实跑指标与会话证据](evidence/b3-flash-source-ids.json)

| 组别 | 端到端耗时 | 已计量 token | 已计量模型调用 | 去重参考链接 | 抓取返回 `2xx` 的参考链接 | 脚本结果 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 单 Agent | 55.5 秒 | 93,805 | 4/4 | 6 | 5 | 通过 |
| 并行研究 | 93.5 秒 | 52,820 | 15/16 | 8 | 3 | 生成三节报告，完整测评未通过 |

Planner 生成复制、一致性、恢复三个标题。三名子 Agent 并行搜索，提交的摘要分别为 1,182、2,424 和 2,355 字符。三份都低于 2,500 字符硬上限，其中两份超过 1,800 字符的提示目标。Writer 首次通过结构化输出提交全部三个章节。

并行组有两名子 Agent 成功抓取。一致性 Agent 尝试抓取不在其搜索结果中的 etcd v3.6 页面，来源校验拒绝该请求，该节依据搜索摘要生成。人工复核还发现恢复小节引用 etcd v3.8 文档时把恢复工具写成了 `etcdctl`，该文档使用 `etcdutl snapshot restore`。 [会话证据](evidence/b3-flash-source-ids.json) · [etcd 恢复文档](https://etcd.io/docs/v3.8/op-guide/recovery/#restoring-from-snapshot)

本轮并行组耗时更长，已计量 token 更少。两组的抓取覆盖不同，并行组有一次调用缺少用量，因此这些数字只代表本轮观测。修复前的对照中，复制摘要为 2,769 字符，被标记为覆盖缺口。 [修复前的对照记录](evidence/b3-comparison-summary.json)

### B3 Flash 完整研究事件流

以下为当次评测捕获的全部 `[deep-research]` 研究事件与两组运行状态。

```text
DeepSeek Flash B3 | archived benchmark terminal events
Query: Compare etcd and Consul. Use exactly these three section headings verbatim: Replication, Consistency, Recovery. Each heading must be just that one word. For each section, verify one distinction using etcd.io/docs or developer.hashicorp.com/consul/docs. Return short Markdown with numbered citations and reference links.
Result single: completed; 55521 ms; path=true; 6 references
Result parallel: completed; 93469 ms; path=false; 8 references

[deep-research] {"event":"child-start","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","phase":"planner","childId":"c8a7651f-7ed8-4779-9ed3-d04e0b8cdd81"}
[deep-research] {"event":"child-end","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","phase":"planner","childId":"c8a7651f-7ed8-4779-9ed3-d04e0b8cdd81","stopReason":"completed","elapsedMs":12238,"calls":1,"meteredCalls":1,"inputTokens":596,"outputTokens":1505}
[deep-research] {"event":"plan","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","sections":["Replication","Consistency","Recovery"]}
[deep-research] {"event":"child-start","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","phase":"research","childId":"76a87a09-b6bf-4f92-92ba-721196aaf158","section":"Replication"}
[deep-research] {"event":"child-start","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","phase":"research","childId":"f3c2ea83-4c7b-49e6-a245-a0df0af4c821","section":"Consistency"}
[deep-research] {"event":"child-start","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","phase":"research","childId":"a70168e7-4e20-46e5-acd8-a7dade5fd5cb","section":"Recovery"}
[deep-research] {"event":"search","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"f3c2ea83-4c7b-49e6-a245-a0df0af4c821","section":"Consistency","tool":"custom_search_tool","succeeded":true,"sourceCount":3}
[deep-research] {"event":"search","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"f3c2ea83-4c7b-49e6-a245-a0df0af4c821","section":"Consistency","tool":"custom_search_tool","succeeded":true,"sourceCount":3}
[deep-research] {"event":"search","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"76a87a09-b6bf-4f92-92ba-721196aaf158","section":"Replication","tool":"custom_search_tool","succeeded":true,"sourceCount":3}
[deep-research] {"event":"search","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"76a87a09-b6bf-4f92-92ba-721196aaf158","section":"Replication","tool":"custom_search_tool","succeeded":true,"sourceCount":3}
[deep-research] {"event":"search","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"a70168e7-4e20-46e5-acd8-a7dade5fd5cb","section":"Recovery","tool":"custom_search_tool","succeeded":true,"sourceCount":3}
[deep-research] {"event":"search","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"a70168e7-4e20-46e5-acd8-a7dade5fd5cb","section":"Recovery","tool":"custom_search_tool","succeeded":true,"sourceCount":3}
[deep-research] {"event":"read","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"f3c2ea83-4c7b-49e6-a245-a0df0af4c821","section":"Consistency","tool":"web_fetch","errorCode":"DEEP_RESEARCH_TOOL_DENIED"}
[deep-research] {"event":"search","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"f3c2ea83-4c7b-49e6-a245-a0df0af4c821","section":"Consistency","tool":"custom_search_tool","succeeded":false,"sourceCount":0}
[deep-research] {"event":"read","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"76a87a09-b6bf-4f92-92ba-721196aaf158","section":"Replication","tool":"web_fetch","status":200}
[deep-research] {"event":"search","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"76a87a09-b6bf-4f92-92ba-721196aaf158","section":"Replication","tool":"custom_search_tool","succeeded":false,"sourceCount":0}
[deep-research] {"event":"read","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"a70168e7-4e20-46e5-acd8-a7dade5fd5cb","section":"Recovery","tool":"web_fetch","status":200}
[deep-research] {"event":"read","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"76a87a09-b6bf-4f92-92ba-721196aaf158","section":"Replication","tool":"web_fetch","errorCode":"DEEP_RESEARCH_TOOL_DENIED"}
[deep-research] {"event":"read","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"76a87a09-b6bf-4f92-92ba-721196aaf158","section":"Replication","tool":"web_fetch","errorCode":"RESEARCH_BENCHMARK_BUDGET_EXHAUSTED"}
[deep-research] {"event":"read","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"a70168e7-4e20-46e5-acd8-a7dade5fd5cb","section":"Recovery","tool":"web_fetch","status":200}
[deep-research] {"event":"search","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"a70168e7-4e20-46e5-acd8-a7dade5fd5cb","section":"Recovery","tool":"custom_search_tool","succeeded":false,"sourceCount":0}
[deep-research] {"event":"read","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","childId":"a70168e7-4e20-46e5-acd8-a7dade5fd5cb","section":"Recovery","tool":"web_fetch","errorCode":"RESEARCH_BENCHMARK_BUDGET_EXHAUSTED"}
[deep-research] {"event":"child-end","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","phase":"research","childId":"f3c2ea83-4c7b-49e6-a245-a0df0af4c821","section":"Consistency","stopReason":"completed","elapsedMs":19988,"calls":3,"meteredCalls":3,"inputTokens":4767,"outputTokens":2394}
[deep-research] {"event":"child-end","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","phase":"research","childId":"76a87a09-b6bf-4f92-92ba-721196aaf158","section":"Replication","stopReason":"completed","elapsedMs":21294,"calls":4,"meteredCalls":4,"inputTokens":7474,"outputTokens":1908}
[deep-research] {"event":"child-end","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","phase":"research","childId":"a70168e7-4e20-46e5-acd8-a7dade5fd5cb","section":"Recovery","stopReason":"completed","elapsedMs":21423,"calls":4,"meteredCalls":4,"inputTokens":8643,"outputTokens":1608}
[deep-research] {"event":"child-start","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","phase":"writer","childId":"eace859c-024f-47d6-8bbb-8f07a4960473"}
[deep-research] {"event":"child-end","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","phase":"writer","childId":"eace859c-024f-47d6-8bbb-8f07a4960473","stopReason":"completed","elapsedMs":41457,"calls":1,"meteredCalls":1,"inputTokens":2480,"outputTokens":6821}
[deep-research] {"event":"report","sessionId":"session-1b3a6f3b-2cd7-4118-99da-2ea0269ce900","runId":"6bfb2bb7-cd87-4c84-9141-a348c3a03cd3","sections":3,"sources":8,"elapsedMs":75122,"failedSections":0}
```
