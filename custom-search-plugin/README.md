---
description: "Install a Harness tool that returns up to three web search results with titles, links, and summaries."
kind: "package-bundle"
---

# Custom search tool

English | [中文](README.zh.md)

## Summary

Ask an agent about recent events with `custom_search_tool`. The tool uses the profile's configured Harness web search provider, including DeepSeek Search where available, and returns up to three sources in provider order.

## Table of contents

- [Install and run](#install)
- [Print a turn](#turn-log)
- [Result fields](#results)

<a id="install"></a>
## Install and run

From the repository root, create a dedicated Web profile named `custom-search`. Choose a fresh name if you already have a profile with that name, since `--from-default-profile` replaces the target profile.

```powershell
pnpm dsh --profile custom-search --from-default-profile web --dump-config
pnpm dsh plugin --profile custom-search add ./custom-search-plugin
pnpm dsh --profile custom-search --dump-config
pnpm dsh --profile custom-search
```

Look for the `dsh-custom-search-plugin` layer and the `custom-search-tool` row in the second dump. With model and search credentials configured, open the Web UI and ask: “Use `custom_search_tool` to find LLMs released last week. Include release dates and source links.”

The tool follows the profile's search provider selection and credentials. Choose a registered provider in the Web search settings or use the profile's default selection. If that provider reports that it cannot authenticate for the current model route, configure its credentials to make the tool available.

<a id="turn-log"></a>
## Print a turn

Start the Web profile with the optional logging overlay, then submit the demo question.

```powershell
pnpm dsh --profile custom-search --patch ./custom-search-plugin/turn-logger.patch.yml
```

Look for `[turn-log]` lines in the server terminal. The overlay prints each turn that starts while it is loaded, including all of its session events and any `agent/pre-step` and `tools/execute` hooks it reaches. Concurrent sessions can interleave. Use `sessionId` and `turn` to select a turn, `line` for log order, `seq` for session event order, and `callId` to match calls with results. Tool arguments and results are available in the Web tool card.

Verify a recorded run with `node custom-search-plugin/verify-turn.js <terminal-log> <session-log> [new-report.json]` from the repository root. Use the JSONL file for the same session, with or without Zstandard compression. The check requires the full event sequence, three results with title, link, and summary, and a final answer citing a returned source.

<a id="results"></a>
## Result fields

Each result has `title`, `link`, and `summary`. A source without a title uses its URL as the title. A missing summary falls back to the search snippet or an empty string. An empty search returns zero results. Provider failures surface through the Harness tool registry.

[Harness bundle installation guide](https://deepseek-harness.github.io/deepseek-harness/develop/basic/publish)
