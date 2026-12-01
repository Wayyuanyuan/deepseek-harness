# 可组装的上下文压缩

[English](README.md) | 中文

可选补丁在模型步骤开始前按顺序执行选定策略。会话的仅追加日志保留原始事件，并用现有压缩事件记录每次替换。恢复会话或从包含替换记录的位置分叉时，会复用相同的上下文。

## 开关压缩

从仓库根目录启动带有工具结果截断服务的 profile。示例使用 `custom-search` 的标准 Web 预设。

```powershell
$env:DSH_CONTEXT_COMPRESSION = 'true'
$env:DSH_CONTEXT_STRATEGIES = 'deduplicate,truncate-tool-results,summarize-history'
pnpm dsh --profile custom-search --patch ./context-compression-plugin/cordis.patch.yml
```

把 `DSH_CONTEXT_COMPRESSION` 改为 `false` 并重启即可关闭本补丁的策略。开启压缩时，如果未设置策略列表，默认仅截断。要单独运行某项，只在列表里填该项名称。评测以外，profile 原有的压缩策略独立生效。终端会打印 `[context-compression]`，包含会话、步骤、策略及替换数。

- `deduplicate` 保留第一条完全相同的成功纯文本结果，用指向其调用的引用替换后续重复结果。匹配只考虑原始结果，排除含非文本块、失败和已替换的结果。
- `truncate-tool-results` 复用预设的内置截断逻辑，确定性地保留头尾。
- `summarize-history` 在新一轮开始时检查历史。非系统历史达到 `DSH_CONTEXT_SUMMARY_THRESHOLD` 估算 token 时，调用预设的摘要后端，将这些历史作为一个范围生成摘要并入日志。阈值默认 12,000，本轮新输入在摘要完成后进入。

## 运行 A/B 评测

使用已构建的仓库，在 SDK profile 中为两组配置同一个模型路由和凭据。如果该 profile 的名称不是 `sdk`，请设置 `DSH_EVAL_SDK_PROFILE`。

```powershell
$env:DSH_EVAL_MAIN_PROVIDER = 'your-provider-id'
$env:DSH_EVAL_MAIN_MODEL = 'your-model-id'
node context-compression-plugin/evaluate.js ./compression-report.json
```

评测覆盖 14 个固定任务，轮换各组的执行顺序，每题每组使用一个新会话。八组包括全关、三项分别单开、全开、以及在全开基础上分别去掉一项。评测补丁关闭自动压缩，保留摘要后端供策略显式调用。请使用保留默认截断配置的标准 SDK 组合，并指定新的报告路径。

报告给出首轮和追问的精确答案成功率、失败数、策略触发次数，以及提供方报告的总输入和未缓存输入。摘要用量和耗时单列，摘要 token 计入实验组总量。`contributions` 给出单开减基线和全开减去掉该项的差值。任一组缺少完整计量时，对应的 token 或缓存差值为 null。上下文变短时，即使前缀变化减少了缓存复用，未缓存输入仍可能减少。供应商缓存策略和预热会影响实测。

两个中段证据用例会记录实际答案，并核验权威证据是否消失。一题丢失唯一的错误码，另一题丢失超时覆盖值，却保留了可能误导模型的默认值。即使模型猜对，只要权威行缺失，仍计为证据丢失。

必要路径验证失败、通过核验的信息损失少于两例，或全关与全开组的输入和缓存读取计量不全时，脚本保留报告并返回非零退出码。在仓库根目录运行 `node --test --test-name-pattern '^B2:' assignment/tests/acceptance.test.js`，用固定模型响应验证每种策略在重启和恢复后的行为。

## 在 LongBench 上评测

从公开的 LongBench `data.zip` 解压 `data/passage_retrieval_en.jsonl`，让评测器读取该 JSONL，按全关、仅截断和全开三组运行 12 道公开测试题。目标段落在开头、中段和末尾的各取四题，保留原始段落、摘要和标准段落编号。 [LongBench 数据集](https://huggingface.co/datasets/zai-org/LongBench)

```powershell
$env:DSH_EVAL_LONGBENCH_JSONL = (Resolve-Path ./data/passage_retrieval_en.jsonl).Path
$env:DSH_EVAL_MAIN_PROVIDER = 'your-provider-id'
$env:DSH_EVAL_MAIN_MODEL = 'your-model-id'
node context-compression-plugin/evaluate.js ./longbench-compression-report.json
node --test --test-name-pattern '^B2:' assignment/tests/acceptance.test.js
$env:DSH_EVAL_LONGBENCH_MATRIX = 'full'
node context-compression-plugin/evaluate.js ./longbench-compression-matrix.json
Remove-Item Env:DSH_EVAL_LONGBENCH_MATRIX
Remove-Item Env:DSH_EVAL_LONGBENCH_JSONL
```

三组用同一个工具各读取一次材料，再在同一会话内追问，追问无需重新读取。公开评测关闭默认工具结果外置，确保全关组使用完整原文。全开组可在追问前生成历史摘要。恢复测试用一条公开中段题，去重测试重复读取两次，并逐策略比较重启前后的实际模型输入。

完整矩阵在同一个空白工作目录中运行全关、三项分别单开、三种两两组合和全开。开头、中段、末尾各取已选题中原文最短的一道，由评测插件在同一批次发出两条相同的工具调用。其余九题各读一次。读取工具是本轮唯一开放的工具，仅在初次读取时可用。输入和缓存总量覆盖真实模型的作答、摘要和追问。报告按组记录每题计划和实际读取次数、策略触发。

报告记录分割、数据哈希、样本 ID、字符范围、回答和证据保留情况。准确率和 token 对应这套接入 SDK 的公开子集，包含工具调用请求和追问，启用摘要的组也计入摘要用量。
