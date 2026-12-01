# Parallel deep research

English | [中文](README.zh.md)

`deep_research` turns a broad research question into a Markdown report with links. The Planner produces three to five headings. The plugin starts a fresh research Agent for each heading concurrently and passes only bounded summaries, source IDs, and coverage gaps to a fresh Writer.

## Run in Web

Use the `custom-search` Web profile with the [custom search bundle](../custom-search-plugin/README.md) installed and search credentials configured. The plugin also uses the profile's Web fetch provider. Start from the repository root.

```powershell
pnpm dsh --profile custom-search --patch ./deep-research-plugin/cordis.patch.yml
```

Ask “Use `deep_research` to compare the replication, consistency, and failure recovery designs of etcd and Consul. Present the resulting Markdown with all references.”

## How the agents work

Each child has its own Session and starts without its parent's chat history. The research workers use `custom_search_tool` for search and `web_fetch` for reading URLs returned by their own searches. The Planner and Writer complete via structured output. Per-worker defaults permit three searches and three reads. The tool has a five-minute cooperative timeout. A failed worker becomes an explicit coverage gap, and a run with no accepted sources fails.

The Writer receives summaries with numbered sources and a flag for successful fetches. The plugin adds the deduplicated bibliography from URLs observed in the workers' search results. A search URL can be listed even when its page is inaccessible. Citation existence and claim support still require inspection.

## Inspect and compare

Filter terminal lines by `[deep-research]` and `runId`. The `plan` event shows the headings. Look for multiple research `child-start` records, then `search` and `read` records for different `childId` values. `child-end` records include elapsed time and reported child token usage. Compare `meteredCalls` with `calls` to detect missing usage. `report` measures tool execution from planning through report assembly.

For the single-Agent comparison, open a fresh conversation with the same main model and same research question. Ask the Agent to use `custom_search_tool` and `web_fetch` directly and provide a Markdown report without delegating. For both runs measure wall time from submission to final answer, and include parent and child token usage in the parallel total. Count distinct links actually cited and check which are reachable and support the associated claims.
