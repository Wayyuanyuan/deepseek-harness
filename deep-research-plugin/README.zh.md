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

Writer 收到摘要、来源编号和抓取是否成功的标记。插件从子 Agent 实际搜索返回的 URL 生成去重后的参考文献列表。链接可能来自有效搜索结果但页面暂时无法访问，仍需核对引用可达性及其能否支持对应论点。

## 检查与对比

按 `[deep-research]` 前缀和 `runId` 筛选终端日志。`plan` 显示大纲。查看多个研究 `child-start`，并核对不同 `childId` 的 `search` 和 `read` 记录。`child-end` 包含耗时和提供方返回的子 Agent token 用量，通过 `meteredCalls` 和 `calls` 判定用量是否完整。`report` 记录从规划到报告组装完成的工具耗时。

单 Agent 对照使用新会话、同一主模型和相同问题，要求 Agent 直接调用 `custom_search_tool` 和 `web_fetch`，自行输出 Markdown 报告。两组都从提交计时到最终答案。并行组的 token 统计合计父 Agent 和所有子 Agent。统计实际引用的去重链接，检查能否打开以及是否支持对应论点。
