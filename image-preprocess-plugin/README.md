# Image preprocessing plugin

English | [中文](README.zh.md)

The overlay routes newly submitted user images through a chosen vision model. The main model receives the original question and a text observation for each image. The Agent Loop saves the rewritten message as a `user/message` event, so resuming or forking a history that contains that event reuses the same observations.

## Run in Web

The overlay selects `qwen-token-plan-individual` and `qwen3.7-plus` for vision. Register this model with image input enabled and save its credentials in the profile that runs the overlay. From the repository root, start that profile, here named `custom-search`.

```powershell
pnpm dsh --profile custom-search --patch ./image-preprocess-plugin/cordis.patch.yml
```

Start a fresh chat and ask a question with an image. In the terminal, find `[image-preprocess]` records with the same `sessionId`. The vision request has `stage: "vision"` and `images: 1`. A main request in a fresh chat has `stage: "main"`, `images: 0`, and a positive `captions` count. Counts describe the request at the Harness model-router hook. The observer writes to stderr so SDK stdout stays available for JSON-RPC.

The replacement applies to newly admitted user images. Existing history and tool-produced images keep their existing processing. If recognition fails or exceeds its output limit, that step fails with a diagnostic. The persisted transcript displays the substituted text for the admitted message, while the original uploaded image reference remains in the inbox receipt.

To verify reuse, send a text-only follow-up after restarting and reopening the chat. Also fork after the image answer and ask the same follow-up in the fork. For each follow-up, inspect the main request for the existing caption and confirm there is no new vision request.

## Compare native and plugin runs

Use a built checkout, Node.js, and Python with Pillow. Register the overlay's vision route in the SDK profile and configure the same image-capable main provider and model for both groups. If your SDK configuration uses a different profile, set `DSH_EVAL_SDK_PROFILE` to its name.

```powershell
$env:DSH_EVAL_MAIN_PROVIDER = 'your-main-provider-id'
$env:DSH_EVAL_MAIN_MODEL = 'your-main-model-id'
python image-preprocess-plugin/generate-cases.py ./image-cases
node image-preprocess-plugin/evaluate.js ./image-cases/cases.json ./image-report.json
```

The generator creates 15 synthetic images covering OCR, chart labels, and color recognition. To use your own 10–20 images, supply the same manifest fields `id`, `image` (relative raster path), `question`, and `answers` (accepted short answers). Each variant uses a fresh session per case and alternates which variant runs first.

The report includes exact-match accuracy after whitespace and case normalization, failures, path verification, successful-run end-to-end p50 and p90, and usage split into main, vision, and combined counts. Token fields sum only calls with provider-reported usage. Compare `reported` with `calls` before interpreting those totals. The evaluator exits nonzero if any case fails or its observed path differs. Use a new report path for each run.
