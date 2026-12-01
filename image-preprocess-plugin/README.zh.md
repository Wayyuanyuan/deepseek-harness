# 图片预处理插件

[English](README.md) | 中文

补丁使用指定视觉模型处理新提交的用户图片。主模型收到原问题和每张图片的文字描述。Agent Loop 将转换后的消息写成 `user/message` 事件，因此恢复或分叉包含该事件的历史时，会复用同一份描述。

## 在 Web 中运行

补丁指定 `qwen-token-plan-individual` 下的 `qwen3.7-plus` 负责识图。请在加载补丁的 profile 中注册该模型、启用图片输入并保存凭据。从仓库根目录启动该 profile，下面以 `custom-search` 为例。

```powershell
pnpm dsh --profile custom-search --patch ./image-preprocess-plugin/cordis.patch.yml
```

开启新聊天，用一张图提问。在终端查找同一 `sessionId` 下带 `[image-preprocess]` 前缀的记录。视觉请求显示 `stage: "vision"` 和 `images: 1`。新聊天中的主模型请求显示 `stage: "main"`、`images: 0`，以及大于零的 `captions`。计数来自 Harness 模型路由钩子。诊断写到标准错误，SDK 可继续使用标准输出传输 JSON-RPC。

替换作用于新接纳的用户图片。历史中已有的图片和工具返回的图片沿用现有处理。若识图失败或达到输出上限，该步骤会报错。已接纳的用户消息在持久化记录中显示为替换后的文字，原始上传图片的引用保留在收件箱回执里。

要验证复用，重启并重新打开会话，再发送纯文字追问。也可以从图片回答之后的节点分叉，在分支中发送同样的追问。分别检查主模型请求仍有原描述，并确认追问没有产生新的视觉请求。

## 对比原生组和插件组

需要已构建的工作区、Node.js 和装有 Pillow 的 Python。在 SDK profile 中注册补丁指定的视觉路由，并为两组配置同一个支持图片输入的主模型和提供方。SDK 使用其他命名 profile 时，将名称设为 `DSH_EVAL_SDK_PROFILE`。

```powershell
$env:DSH_EVAL_MAIN_PROVIDER = 'your-main-provider-id'
$env:DSH_EVAL_MAIN_MODEL = 'your-main-model-id'
python image-preprocess-plugin/generate-cases.py ./image-cases
node image-preprocess-plugin/evaluate.js ./image-cases/cases.json ./image-report.json
```

生成器创建 15 张合成图，覆盖文字识别、图表标签和颜色识别。若使用自备的 10–20 张图片，清单沿用 `id`、`image`（相对图片路径）、`question` 和 `answers`（可接受的简短答案）字段。每题每组使用新会话，交替运行顺序。

报告包含归一化空白和大小写后的精确匹配准确率、失败数、路径验证、成功轮次的端到端 p50 和 p90，以及主模型、视觉模型和合计用量。Token 字段仅汇总提供方返回过用量的调用，解读时请对照 `reported` 和 `calls`。若有用例失败或实际路径不同，脚本会以非零状态退出。每次运行使用新的报告路径。
