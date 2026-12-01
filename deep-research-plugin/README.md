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

Research prompts target summaries of 1,800 characters or fewer. The plugin accepts summaries up to 2,500 characters. Search results carry source IDs. Workers submit IDs from their own results and fetch the corresponding URLs. The Writer receives the summaries, source IDs and fetch status, and uses only `structured_output` to submit claims with IDs from their own section. If the Writer finishes with plain text, the plugin retries once with the same notes.

The plugin renders the Markdown and numbers citations from the submitted IDs. It deduplicates fragment variants and keeps the original search URL of the first citation, including its query string. Snippet-only sources may still appear in the report. Verify that each source supports the associated claim.

## Inspect and compare

Filter terminal lines by `[deep-research]` and `runId`. The `plan` event shows the headings. Look for multiple research `child-start` records, then `search` and `read` records for different `childId` values. `child-end` records include elapsed time and reported child token usage. Compare `meteredCalls` with `calls` to detect missing usage. `report` measures tool execution from planning through report assembly.

For the single-Agent comparison, open a fresh conversation with the same main model and same research question. Ask the Agent to use `custom_search_tool` and `web_fetch` directly and provide a Markdown report without delegating. For both runs measure wall time from submission to final answer, and include parent and child token usage in the parallel total. Count distinct links actually cited and check which are reachable and support the associated claims.

<a id="b3-evaluation"></a>
## Run the automated checks and comparison

Build the checkout and run the following from its root. The checks start the shipped Web profile on a loopback port with fixture model, search, and fetch providers. They verify both paths, worker overlap, isolated inputs, source ID and citation validation, the one-retry limit for the Writer, and the repeated-fetch limit.

```sh
node --test assignment/tests/research.test.js
node deep-research-plugin/evaluate.js ./b3-comparison
```

The comparison uses real providers from `custom-search` and starts a fresh standard-preset Session per group. Model, search, and fetch calls can consume provider quota or incur charges. Set `DSH_EVAL_WEB_PROFILE` to use another configured Web profile. Set both `DSH_EVAL_MAIN_PROVIDER` and `DSH_EVAL_MAIN_MODEL` to override its default model selection. The single-Agent budget is six searches and six fetches. The parallel budget is two of each for each of three research workers. The benchmark removes an exhausted tool from subsequent requests.

Use a new output directory. The script saves the Markdown reports, Session evidence, parallel event trace, and a JSON comparison of submit-to-finish time, metered tokens and deduplicated references. A fetch observed in the run establishes the reachability status. Review whether each source supports its claim. The script exits nonzero for a failed or incomplete comparison and retains the results it collected.
