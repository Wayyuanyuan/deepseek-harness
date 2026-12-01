# 并行深度研究

[English](README.md) | 中文

`deep_research` 将研究问题整理为带来源链接的 Markdown 报告。Planner 生成三到五个子标题。插件为每个标题并发启动独立研究 Agent，再把限定长度的摘要、来源编号和覆盖缺口交给独立的 Writer。

## 在 Web 中运行

使用已安装 [自定义搜索组合包](../custom-search-plugin/README.zh.md) 并配置搜索凭据的 `custom-search` Web profile。插件也使用该 profile 的网页抓取提供方。从仓库根目录启动。

```powershell
pnpm dsh --profile custom-search --patch ./deep-research-plugin/cordis.patch.yml
```

示例问题：“请用 `deep_research` 比较 etcd 和 Consul 的复制、一致性和故障恢复设计，并输出生成的 Markdown 报告，保留全部参考链接。”

## Agent 如何协作

每个子 Agent 都有独立 Session，启动时没有父会话聊天历史。研究 Agent 通过 `custom_search_tool` 搜索，并用 `web_fetch` 阅读自己的搜索结果链接。Planner 和 Writer 通过结构化输出完成。默认每个研究 Agent 最多搜索三次、阅读三次。工具的协作取消超时为五分钟。子任务失败会标为覆盖缺口，所有来源均未通过校验时整次运行失败。

研究提示词要求以 1,800 字符以内为摘要目标。插件接受最长 2,500 字符的摘要。搜索结果带有来源 ID。研究 Agent 提交属于自己搜索结果的 ID，并用对应 URL 抓取页面。Writer 收到摘要、来源 ID 和抓取状态，只能通过 `structured_output` 提交论点及该章节的来源 ID。如果 Writer 以纯文本结束，插件用同一批笔记重试一次。

插件根据提交的 ID 生成 Markdown 和引用编号。仅锚点不同的链接会合并，参考文献保留首次引用的原始搜索 URL 及其查询参数。报告也可引用仅有搜索摘要的来源。核查每个来源是否支持对应论点。

## 检查与对比

按 `[deep-research]` 前缀和 `runId` 筛选终端日志。`plan` 显示大纲。查看多个研究 `child-start`，并核对不同 `childId` 的 `search` 和 `read` 记录。`child-end` 包含耗时和提供方返回的子 Agent token 用量，通过 `meteredCalls` 和 `calls` 判定用量是否完整。`report` 记录从规划到报告组装完成的工具耗时。

单 Agent 对照使用新会话、同一主模型和相同问题，要求 Agent 直接调用 `custom_search_tool` 和 `web_fetch`，自行输出 Markdown 报告。两组都从提交计时到最终答案。并行组的 token 统计合计父 Agent 和所有子 Agent。统计实际引用的去重链接，检查能否打开以及是否支持对应论点。

<a id="b3-evaluation"></a>
## 运行自动检查和对照评测

构建后在仓库根目录执行以下命令。自动检查在回环地址启动真实 Web profile，使用固定的模型、搜索和抓取响应，验证两组运行路径、研究并行、输入隔离、来源 ID 与引用校验、Writer 单次重试和重复抓取上限。

```sh
node --test assignment/tests/research.test.js
node deep-research-plugin/evaluate.js ./b3-comparison
```

对照评测使用 `custom-search` profile 的真实服务，两组各开一个标准模式的新 Session。模型、搜索和抓取调用可能消耗服务额度或产生费用。设置 `DSH_EVAL_WEB_PROFILE` 可使用其他已配置的 Web profile。同时设置 `DSH_EVAL_MAIN_PROVIDER` 和 `DSH_EVAL_MAIN_MODEL` 可覆盖默认模型。单 Agent 最多搜索、抓取各六次。并行组有三个研究 Agent，每个最多搜索、抓取各两次。达到上限的工具会从后续模型请求移除。

每次使用新的输出目录。脚本保存 Markdown 报告、Session 证据、并行事件日志，以及记录提交到结束的耗时、计量 token 和去重引用的 JSON。引用可达状态来自实跑中观测到的抓取，论点是否得到来源支持需要单独核查。验证失败或结果不完整时，脚本保留已采集的数据并返回非零退出码。
