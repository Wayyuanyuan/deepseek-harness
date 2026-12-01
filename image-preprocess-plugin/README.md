# Image preprocessing plugin

English | [中文](README.zh.md)

The plugin routes newly submitted user images through a chosen vision model. The main model receives the original question, a text observation for each image, and a direction to answer from those observations without reopening the uploads. The Agent Loop saves the rewritten message as a `user/message` event, so resuming or forking a history that contains that event reuses the same observations.

## Run in Web

Link the plugin to the Web profile once from the repository root. Use the same profile name in both commands.

```powershell
pnpm dsh plugin --profile web add link:./image-preprocess-plugin
pnpm dsh --profile web
```

Register the vision model under **Settings → Models** and enable image input. Open **Settings → General → Image preprocessing**, enable the switch, enter the vision provider and model IDs, and save. The next image submission uses the saved route. Switch off and save to send new images directly to an image-capable main model. Each image submission keeps the route it started with.

Start a fresh chat and ask a question with an image. In the terminal, find `[image-preprocess]` records with the same `sessionId`. The vision request has `stage: "vision"` and `images: 1`. A main request in a fresh chat has `stage: "main"`, `images: 0`, and a positive `captions` count. Counts describe the request at the Harness model-router hook. The observer writes to stderr so SDK stdout stays available for JSON-RPC.

The replacement applies to newly admitted user images. Existing history and tool-produced images keep their existing processing. If recognition fails or exceeds its output limit, that step fails with a diagnostic. The persisted transcript displays the substituted text for the admitted message, while the original uploaded image reference remains in the inbox receipt.

To verify reuse, send a text-only follow-up after restarting and reopening the chat. Also fork after the image answer and ask the same follow-up in the fork. For each follow-up, inspect the main request for the existing caption and confirm there is no new vision request.

From the repository root, run `node --test --test-name-pattern '^B1:' assignment/tests/acceptance.test.js` after building to automate the fork and resume checks with fixed model responses.

## Compare runs in the browser

Keep both SSH forwards open. The browser benchmark expects `dsh-main` at `http://127.0.0.1:8000/v1` and `dsh-vision` at `http://127.0.0.1:8001/v1`. It configures both routes with the smaller of their reported context windows. Use a built checkout and Microsoft Edge on Windows. Run the [browser benchmark](evaluate-web.js) from the checkout root.

```powershell
node image-preprocess-plugin/evaluate-web.js image-preprocess-plugin/cases/cases.json ./b1-web-report
```

The script starts an isolated Web profile, opens a fresh minimal-mode session per image, uploads the image, and sends the question. It runs the whole manifest with image preprocessing off, saves the switch on in General Settings, and repeats. Add `--limit 1` to try one case per group or `--show-browser` to watch.

Both groups disable `read_image`, shell tools, and the working-directory tool in the benchmark profile. Reopening the upload can add a second image to the same request, which a single-image endpoint rejects. The benchmark measures answers produced from the image or its description.

The 30-image challenge set has ten cases each at basic, intermediate, and advanced difficulty. It covers labeled cards and charts, arithmetic across invoice rows and paired bars, conditional table aggregation, and timetable joins. Run it through the same two Web variants.

```powershell
node image-preprocess-plugin/evaluate-web.js image-preprocess-plugin/challenge-cases/cases.json ./b1-challenge-report
```

For cases with a difficulty label, `variants[].byDifficulty` reports accuracy, request-path coverage, p50/p90, and model usage per tier. Use the supplied PNGs for evaluation or regenerate them in a new directory with `python image-preprocess-plugin/generate-challenge-cases.py <new-directory>` and Pillow.

The public benchmark samples 20 distinct images each from ChartQA, TextVQA validation, and the LMMs-Lab AI2D test split. It keeps one annotated question per image and interleaves the sources in a single manifest. Use a Python environment with `pyarrow`, `requests`, and Pillow. The cache retains the downloaded annotation and dataset files. Use new directories for the prepared cases and each run.

```powershell
python image-preprocess-plugin/prepare-public-cases.py ./.dsh-report/b1-public-cases --cache ./.dsh-report/b1-public-cache
node image-preprocess-plugin/evaluate-web.js ./.dsh-report/b1-public-cases/cases.json ./.dsh-report/b1-public-report
```

Each case records its source image and question or row identifier, split, download URL, and image hash. The evaluator uses the same image and accepted answer list in both groups.

`report.json` contains answers, exact-match accuracy, request-path checks, p50/p90 from the send click to the recorded turn end, and model usage. `results.jsonl` records each completed or failed case as the run progresses. `request-metrics.jsonl` and `harness-home/sessions/` contain the request and session evidence. Latency includes the SSH forwards. The desktop profile can stay open while the benchmark runs.

## Compare native and plugin runs

Use a built checkout and Node.js. Set the vision provider and model in [the benchmark overlay](cordis.patch.yml) and register that route in the SDK profile. Configure the same image-capable main provider and model for both groups. If your SDK configuration uses a different profile, set `DSH_EVAL_SDK_PROFILE` to its name.

```powershell
$env:DSH_EVAL_MAIN_PROVIDER = 'your-main-provider-id'
$env:DSH_EVAL_MAIN_MODEL = 'your-main-model-id'
node image-preprocess-plugin/evaluate.js image-preprocess-plugin/cases/cases.json ./image-report.json
```

The original manifest contains 15 synthetic images covering OCR, chart labels, and color recognition. The optional [generator](generate-cases.py) uses Python with Pillow. Custom manifests support 10–60 images with `id`, `image` (relative raster path), `question`, and `answers` (accepted short answers). Set the optional `difficulty` field to `basic`, `intermediate`, or `advanced`. The SDK script opens a fresh session for each case and variant, and alternates which variant runs first.

The report includes exact-match accuracy after whitespace and case normalization, failures, path verification, successful-run end-to-end p50 and p90, and usage split into main, vision, and combined counts. Token fields sum only calls with provider-reported usage. Both evaluators preserve the report and exit nonzero if a case fails, its observed path differs, or token usage is incomplete. Use a new report path for each run.
