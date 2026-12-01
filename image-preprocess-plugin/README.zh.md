# 图片预处理插件

[English](README.md) | 中文

插件使用指定视觉模型处理新提交的用户图片。主模型收到原问题、每张图片的文字描述及一条指令，要求它根据描述直接回答，避免重新打开上传的图片。Agent Loop 将转换后的消息写成 `user/message` 事件，因此恢复或分叉包含该事件的历史时，会复用同一份描述。

## 在 Web 中运行

从仓库根目录将插件链接到 Web profile 一次。两条命令使用同一个 profile 名称。

```powershell
pnpm dsh plugin --profile web add link:./image-preprocess-plugin
pnpm dsh --profile web
```

在**设置 → 模型**注册视觉模型并勾选图片输入。打开**设置 → 通用设置 → 图片预处理**，开启开关，填写视觉提供商和模型 ID，再保存。下次提交图片时使用已保存的路由。关闭并保存后，新图片直接交给支持图片输入的主模型。已开始处理的图片沿用当时的路由。

开启新聊天，用一张图提问。在终端查找同一 `sessionId` 下带 `[image-preprocess]` 前缀的记录。视觉请求显示 `stage: "vision"` 和 `images: 1`。新聊天中的主模型请求显示 `stage: "main"`、`images: 0`，以及大于零的 `captions`。计数来自 Harness 模型路由钩子。诊断写到标准错误，SDK 可继续使用标准输出传输 JSON-RPC。

替换作用于新接纳的用户图片。历史中已有的图片和工具返回的图片沿用现有处理。若识图失败或达到输出上限，该步骤会报错。已接纳的用户消息在持久化记录中显示为替换后的文字，原始上传图片的引用保留在收件箱回执里。

要验证复用，重启并重新打开会话，再发送纯文字追问。也可以从图片回答之后的节点分叉，在分支中发送同样的追问。分别检查主模型请求仍有原描述，并确认追问没有产生新的视觉请求。

构建后在仓库根目录运行 `node --test --test-name-pattern '^B1:' assignment/tests/acceptance.test.js`，用固定模型响应自动检查分叉和恢复。

## 在浏览器中跑对照实验

保持两个 SSH 转发开启。浏览器评测通过 `http://127.0.0.1:8000/v1` 使用 `dsh-main`，通过 `http://127.0.0.1:8001/v1` 使用 `dsh-vision`。两条路由均使用提供方报告的较小上下文窗口。在 Windows 上使用已构建的工作区和 Microsoft Edge，从仓库根目录运行[浏览器评测脚本](evaluate-web.js)。

```powershell
node image-preprocess-plugin/evaluate-web.js image-preprocess-plugin/cases/cases.json ./b1-web-report
```

脚本启动独立的 Web profile，为每张图新建极简模式会话、上传图片并发送问题。它先关闭图片预处理跑完一组，再在通用设置打开开关并保存，然后重复同一批题。加 `--limit 1` 可先跑每组一题，加 `--show-browser` 可观看操作过程。

两组均在评测 profile 中关闭 `read_image`、Shell 和工作目录工具。再次读取上传文件可能在同一请求里加入第二张图片，单图模型端点会拒绝该请求。评测只衡量根据图片或图片描述生成的回答。

30 图挑战集包含基础、中等和困难各 10 题，覆盖标签与图表读取、发票和双系列柱状图计算、带条件的表格汇总及换乘时刻推算。用同一 Web 脚本运行原生与插件两组。

```powershell
node image-preprocess-plugin/evaluate-web.js image-preprocess-plugin/challenge-cases/cases.json ./b1-challenge-report
```

有难度标签的用例在 `variants[].byDifficulty` 中按档记录准确率、路径核验数、p50/p90 和模型用量。评测直接读取随仓库提供的 PNG。安装 Pillow 后，可运行 `python image-preprocess-plugin/generate-challenge-cases.py <新目录>` 重新生成题库。

公开数据集对照从 ChartQA、TextVQA 验证集和 LMMs-Lab 打包的 AI2D 测试集各抽 20 张不同的图。每张图保留一道标注问题，三个来源交错排列在同一清单中。Python 环境需安装 `pyarrow`、`requests` 和 Pillow。缓存目录保留下载的标注和数据文件。每次准备题库和实跑使用新的输出目录。

```powershell
python image-preprocess-plugin/prepare-public-cases.py ./.dsh-report/b1-public-cases --cache ./.dsh-report/b1-public-cache
node image-preprocess-plugin/evaluate-web.js ./.dsh-report/b1-public-cases/cases.json ./.dsh-report/b1-public-report
```

清单逐题记录来源图片、问题或行号、数据分割、下载地址和图片哈希。两组读取同一张图和同一份可接受答案。

`report.json` 包含答案、精确匹配准确率、请求路径、从点击发送到记录轮次结束的 p50/p90 延迟，以及模型用量。`results.jsonl` 随运行逐题写入完成或失败的结果。`request-metrics.jsonl` 和 `harness-home/sessions/` 保留请求与会话证据。延迟包含 SSH 转发时间。评测期间可以继续使用自己的桌面 profile。

## 对比原生组和插件组

需要已构建的工作区和 Node.js。在[评测补丁](cordis.patch.yml)中设置视觉提供商和模型，并在 SDK profile 中注册该路由。为两组配置同一个支持图片输入的主模型和提供方。SDK 使用其他命名 profile 时，将名称设为 `DSH_EVAL_SDK_PROFILE`。

```powershell
$env:DSH_EVAL_MAIN_PROVIDER = 'your-main-provider-id'
$env:DSH_EVAL_MAIN_MODEL = 'your-main-model-id'
node image-preprocess-plugin/evaluate.js image-preprocess-plugin/cases/cases.json ./image-report.json
```

原始清单包含 15 张合成图，覆盖文字识别、图表标签和颜色识别。可选的[样本生成器](generate-cases.py)需要 Python 和 Pillow。自备清单支持 10–60 张图片，填写 `id`、`image`（相对图片路径）、`question` 和 `answers`（可接受的简短答案）。可选字段 `difficulty` 使用 `basic`、`intermediate` 或 `advanced`。SDK 脚本每题每组使用新会话，交替运行顺序。

报告包含归一化空白和大小写后的精确匹配准确率、失败数、路径验证、成功轮次的端到端 p50 和 p90，以及主模型、视觉模型和合计用量。Token 字段仅汇总提供方返回过用量的调用。用例失败、实际路径不同或 token 计量不全时，两套脚本均保留报告并返回非零退出码。每次运行使用新的报告路径。
