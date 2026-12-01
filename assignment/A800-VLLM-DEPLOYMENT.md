# 在 A800 上部署 vLLM 并接入 DeepSeek Harness

在单张 A800 80GB 上启动两个本地模型服务，通过 SSH 转发让 Windows 上的 DeepSeek Harness（DSH）调用。完成条件是 Windows 能访问两条模型路由，DSH 能用本地主模型回答文本问题，B1 能在新会话里用本地视觉模型处理一张图并给出回答。

## 1. 确认服务器和模型

执行前确认 A800 的 Linux SSH 地址、用户名、可用 GPU 和有写权限的工作目录。以下命令以整张 80GB 卡可用为起点。记录 GPU 型号、空闲显存和驱动版本。如果机器分配的是 MIG 实例或 GPU 正在被其他任务使用，以可用显存为准。 [vLLM GPU 安装文档](https://docs.vllm.ai/en/latest/getting_started/installation/gpu/)

| 用途 | 模型 | vLLM 模型 ID | 端口 |
| --- | --- | --- | --- |
| 主模型，供 B1 原生组和插件组共用，也供 B2、B3 使用 | [Qwen3-VL-8B-Instruct](https://huggingface.co/Qwen/Qwen3-VL-8B-Instruct) | `dsh-main` | 8000 |
| B1 图片描述和 OCR | [Qwen3-VL-4B-Instruct](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct) | `dsh-vision` | 8001 |

## 2. 在 A800 的 Linux 机器安装 vLLM

通过 SSH 登录服务器，在有写权限且有足够磁盘空间的目录执行。若 `uv` 尚未安装，按官方步骤安装后重新打开登录 shell。首次启动会下载模型权重。 [uv 安装文档](https://docs.astral.sh/uv/getting-started/installation/) · [vLLM 安装文档](https://docs.vllm.ai/en/latest/getting_started/installation/gpu/index.html?device=cuda)

```bash
nvidia-smi
df -h .
uv --version
uv venv --python 3.12 .venv-vllm
source .venv-vllm/bin/activate
uv pip install vllm --torch-backend=auto
vllm --version
```

## 3. 在 A800 上启动两个服务

在同一工作目录打开两个终端或两个 tmux 窗格，分别运行下方命令并保持进程运行。先等主模型成功启动，再启动视觉模型。两条命令都使用 BF16、监听服务器的回环地址，12G 和 4G 是各自的 **KV 缓存预算**。模型权重和推理开销另外占用显存。参数是起步配置，验收时记录两服务同时运行后的实际显存。 [vLLM 启动参数](https://docs.vllm.ai/en/latest/cli/serve/) · [Qwen3-VL 部署指南](https://docs.vllm.ai/projects/recipes/en/stable/Qwen/Qwen3-VL.html)

**终端一启动主模型。** 工具调用供 B2、B3 使用。前缀缓存和 prompt token 明细供 B2 计量使用。 [8B 工具调用模板](https://huggingface.co/Qwen/Qwen3-VL-8B-Instruct/raw/main/chat_template.json) · [vLLM 前缀缓存](https://docs.vllm.ai/en/latest/features/automatic_prefix_caching/)

```bash
source .venv-vllm/bin/activate
vllm serve Qwen/Qwen3-VL-8B-Instruct \
  --host 127.0.0.1 --port 8000 \
  --served-model-name dsh-main \
  --dtype bfloat16 --max-model-len 32768 \
  --kv-cache-memory-bytes 12G --max-num-seqs 8 \
  --limit-mm-per-prompt '{"image":1,"video":0}' \
  --enable-auto-tool-choice --tool-call-parser hermes \
  --enable-prefix-caching --enable-prompt-tokens-details
```

**终端二启动视觉模型。** 这条服务负责单图预处理。

```bash
source .venv-vllm/bin/activate
vllm serve Qwen/Qwen3-VL-4B-Instruct \
  --host 127.0.0.1 --port 8001 \
  --served-model-name dsh-vision \
  --dtype bfloat16 --max-model-len 8192 \
  --kv-cache-memory-bytes 4G --max-num-seqs 2 \
  --limit-mm-per-prompt '{"image":1,"video":0}'
```

在服务器上验证两个端点各自返回预期模型 ID，再记录此时的显存占用。若启动报错，先查看服务日志。GPU 运行显存不足时，从降低对应实例的 `--max-num-seqs` 或 KV 缓存预算入手。若报错明确指向 KV 缓存容不下单条最长请求，降低该实例的 `--max-model-len` 或在显存允许时增加它的 KV 缓存。 [vLLM 服务接口](https://docs.vllm.ai/en/latest/serving/online_serving/)

```bash
curl -fsS http://127.0.0.1:8000/v1/models
curl -fsS http://127.0.0.1:8001/v1/models
nvidia-smi
```

## 4. 在 Windows 打通 SSH 转发

将 `user@a800-host` 替换成实际 SSH 登录地址。在 Windows PowerShell 开启转发并保持此窗口运行。若 Windows 本地端口已被占用，可改写 `-L` 后每组的第一个端口，并同步调整下文的 DSH 基础 URL。

```powershell
ssh -o ExitOnForwardFailure=yes -N -L 8000:127.0.0.1:8000 -L 8001:127.0.0.1:8001 user@a800-host
```

在另一个 Windows PowerShell 窗口验证两个模型列表和主模型的文本响应。主模型应当返回回答和 `usage`。

```powershell
curl.exe -fsS http://127.0.0.1:8000/v1/models
curl.exe -fsS http://127.0.0.1:8001/v1/models
$body = @{
  model = 'dsh-main'
  messages = @(@{ role = 'user'; content = 'Reply with the value of 2 + 3.' })
  max_tokens = 32
} | ConvertTo-Json -Depth 5
$result = Invoke-RestMethod -Uri 'http://127.0.0.1:8000/v1/chat/completions' -Method Post -ContentType 'application/json' -Body $body
$result | ConvertTo-Json -Depth 8
```

## 5. 配置 DSH 并跑 B1 首轮验收

在实际使用的 Web profile 中打开 **设置 → 模型 → 自定义模型 API**，按下表添加两条路由。协议均选 **OpenAI Chat Completions**，两个模型的输入类型均勾选**文本和图片**。以上启动命令的服务通过回环地址和 SSH 访问，DSH 的 API key 栏填占位值 `local-vllm`。 [DSH 模型设置](../docs/user/guide/providers.zh.md#添加自定义模型-api) · [本地端点凭据说明](../packages/llm/llm-pi-ai/README.md)

| Provider ID | 基础 URL | 模型 ID | 上下文窗口 |
| --- | --- | --- | --- |
| `local-main` | `http://127.0.0.1:8000/v1` | `dsh-main` | 32768 |
| `local-vision` | `http://127.0.0.1:8001/v1` | `dsh-vision` | 8192 |

在 DSH 中选 `local-main/dsh-main` 发起一次纯文字对话。确认主模型可用后，把 [B1 patch](../image-preprocess-plugin/cordis.patch.yml) 的 `config.provider` 改为 `local-vision`，`config.model` 改为 `dsh-vision`。从仓库根目录启动同一个 Web profile。下例用 `custom-search`，若实际使用 `web`，把参数换成 `web`。

```powershell
pnpm dsh --profile custom-search --patch ./image-preprocess-plugin/cordis.patch.yml
```

新建会话，选 `dsh-main`，上传一张有清晰文字或编号的图并提问。保存输入和回答，再按同一个 `sessionId` 从终端提取两条 `[image-preprocess]` 请求记录。

| 阶段 | 预期模型 | 预期请求内容 |
| --- | --- | --- |
| `vision` | `local-vision/dsh-vision` | `images: 1` |
| `main` | `local-main/dsh-main` | `images: 0`, `captions: 1` |

## 6. 交接执行结果

回报两服务实际启动参数、模型 ID、vLLM 版本、模型权重版本（能获取时）、显存占用、Windows 探测结果，以及 B1 的问题、回答和两条路径日志。如果某一步未通过，记录失败步骤和第一个相关错误。输出日志中保留模型和阶段字段，访问令牌用占位符代替。

开始正式实验时，将两条路由也配置到评测实际使用的 SDK profile。B1 用 `DSH_EVAL_MAIN_PROVIDER=local-main`、`DSH_EVAL_MAIN_MODEL=dsh-main` 跑 15 张图。B2 在跑批前确认服务端能返回每请求的缓存 token，DSH 的 pi-ai 映射会省略零命中的字段。B3 单独验证可用的搜索和抓取提供方。 [B1 评测](../image-preprocess-plugin/README.zh.md#对比原生组和插件组) · [B2 评测](../context-compression-plugin/README.zh.md#运行-ab-评测) · [B3 验证](../deep-research-plugin/README.zh.md#检查与对比) · [DSH 缓存字段映射](../packages/llm/llm-pi-ai/src/stream.ts)
