# A、B1、B2 测评

从仓库根目录运行。先执行 `pnpm install` 和 `pnpm run build`，使用 Node.js 24.9 或更新版本。自动检查和评测命令均使用 JavaScript。B1 的原始 15 图和分层挑战 30 图均随仓库提供。

## 无密钥检查

```sh
node --test assignment/tests/acceptance.test.js
```

这组检查启动隔离的 SDK profile，使用固定的模型和搜索响应。A 核验工具注册、前三条结果及答案中的来源链接。B1 核验模型调用顺序、图片描述持久化和 fork、resume 后的复用。B2 对每种压缩策略用同一份已保存的 Session 记录和相同追问比较恢复前后的模型输入，比较消息内容、顺序和工具定义，忽略新接纳消息的内部 ID。

## A：核验 Web 搜索实跑

按[自定义搜索工具](../custom-search-plugin/README.zh.md#turn-log)启动带日志补丁的 Web profile。输入一个需要近期信息的问题，保存终端日志和同一 `sessionId` 的 Session JSONL 文件。默认 Session 根目录为 `DSH_HOME/sessions`，文件名类似 `session.v4.jsonl` 或 `session.v4.jsonl.zstd`。

```sh
node custom-search-plugin/verify-turn.js ./turn-log.txt ./session.v4.jsonl.zstd ./a-turn-report.json
```

脚本核验七类事件的顺序，关联成功的搜索调用和持久化结果，检查三条结果的字段及最终回答中的来源链接。报告包含所用的 Query、结果、回答和事件序列。

## B1 图像对照

按[浏览器评测说明](../image-preprocess-plugin/README.zh.md#在浏览器中跑对照实验)准备主模型、视觉模型和浏览器。

```sh
node image-preprocess-plugin/evaluate-web.js image-preprocess-plugin/cases/cases.json ./b1-web-report
node image-preprocess-plugin/evaluate-web.js image-preprocess-plugin/challenge-cases/cases.json ./b1-challenge-report
```

每轮的两组使用同一套图片。查看各自输出目录的 `report.json`，检查请求路径、准确率、p50/p90 和用量。30 图挑战集的三个难度各有 10 题，报告按难度给出同样的指标。`--limit 1` 可用于检查单题路径。也可用[同一清单跑 SDK 对照](../image-preprocess-plugin/README.zh.md#对比原生组和插件组)。

公开 60 图对照从三个数据集各取 20 张。用安装了 `pyarrow`、`requests` 和 Pillow 的 Python 环境运行准备脚本，再用同一 Web 评测器运行两组。

```powershell
python image-preprocess-plugin/prepare-public-cases.py ./.dsh-report/b1-public-cases --cache ./.dsh-report/b1-public-cache
node image-preprocess-plugin/evaluate-web.js ./.dsh-report/b1-public-cases/cases.json ./.dsh-report/b1-public-report
```

## B2 上下文压缩对照

按[压缩评测说明](../context-compression-plugin/README.zh.md#运行-ab-评测)配置支持工具调用并返回缓存用量的 SDK 模型路由。

```powershell
$env:DSH_EVAL_MAIN_PROVIDER = 'dsh-main'
$env:DSH_EVAL_MAIN_MODEL = 'dsh-main'
node context-compression-plugin/evaluate.js ./b2-report.json
```

用本机 SDK 注册的实际 Provider ID 和模型 ID 替换示例值。报告包括 14 个固定任务、8 组策略的路径和成功率、全关与全开的输入和缓存数据，以及至少两个通过核验的信息损失案例。

公开对照使用 LongBench 的英文段落检索测试集。下载官方 `data.zip` 后解压 `data/passage_retrieval_en.jsonl`，在同一模型配置下运行三组对照和公开样本的恢复测试。 [LongBench 数据集](https://huggingface.co/datasets/zai-org/LongBench)

```powershell
$env:DSH_EVAL_LONGBENCH_JSONL = (Resolve-Path ./data/passage_retrieval_en.jsonl).Path
node context-compression-plugin/evaluate.js ./b2-longbench-report.json
node --test --test-name-pattern '^B2:' assignment/tests/acceptance.test.js
$env:DSH_EVAL_LONGBENCH_MATRIX = 'full'
node context-compression-plugin/evaluate.js ./b2-longbench-matrix.json
Remove-Item Env:DSH_EVAL_LONGBENCH_MATRIX
Remove-Item Env:DSH_EVAL_LONGBENCH_JSONL
```

12 道公开题按目标段落位置分三档。三组均关闭自动压缩和工具结果外置，脚本接着运行同一会话的追问。全开组调用摘要模型时，摘要输入计入总量。报告记录实际可见的目标段落与答案变化。

完整矩阵在同一个空白工作目录中运行全关、三项分别单开、三种两两组合和全开。每档原文最短的一题由评测插件在同一批次中发出两次相同的读取调用，其余九题各读一次。读取工具仅对初次读取开放。各组使用相同题目和读取次数，测量真实模型作答、追问和摘要的用量，并逐组核验策略触发。

## 结果判读

脚本用退出码 0 表示验证通过。B1、B2 量化评测保留用例失败和计量缺失的报告，出现路径不符、用例失败或验收所需计量不全时返回非零退出码。回答准确率和任务成功率按实测结果记录。每次评测使用新的报告路径。

## B3 补充验证

B3 提供真实 Web 进程的固定响应检查和同题实跑对照。命令、调用预算和报告字段见 [B3 测评说明](../deep-research-plugin/README.zh.md#b3-evaluation)。已有实跑指标和覆盖缺口见[补充实验结果](RESULTS.md#b3-supplementary-results)。
