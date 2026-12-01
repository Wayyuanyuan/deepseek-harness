# Composable context compression

English | [中文](README.zh.md)

The optional overlay runs selected strategies in order before a model step. It keeps original events in the append-only session log and records each replacement using the existing compaction events. Resuming a session or forking after the recorded replacement reuses that context.

## Turn compression on or off

Run from the repository root in a profile whose agent preset includes a tool-result pruner. The example uses the standard Web preset in `custom-search`.

```powershell
$env:DSH_CONTEXT_COMPRESSION = 'true'
$env:DSH_CONTEXT_STRATEGIES = 'deduplicate,truncate-tool-results,summarize-history'
pnpm dsh --profile custom-search --patch ./context-compression-plugin/cordis.patch.yml
```

Set `DSH_CONTEXT_COMPRESSION` to `false` and restart to disable this overlay's strategies. With compression enabled, leaving the strategy list unset selects truncation. To run a single strategy, put its name in the list. Existing profile compaction still applies independently outside the benchmark. The terminal prints `[context-compression]` with the session, step, strategy, and replacement count.

- `deduplicate` keeps the first exact successful text result and replaces later identical original results with a reference to its call. Rich, failed, and previously replaced results are excluded from matching.
- `truncate-tool-results` applies the preset's built-in deterministic head-and-tail pruner.
- `summarize-history` uses the preset's compaction backend at the start of a new turn when prior non-system history reaches `DSH_CONTEXT_SUMMARY_THRESHOLD` estimated tokens, default 12,000. It summarizes that prior history as one span and records the generated summary. The new user input enters after summarization.

## Run the A/B evaluation

Use a built checkout and configure the same model route and credentials in an SDK profile for both groups. Set `DSH_EVAL_SDK_PROFILE` if that profile is named something other than `sdk`.

```powershell
$env:DSH_EVAL_MAIN_PROVIDER = 'your-provider-id'
$env:DSH_EVAL_MAIN_MODEL = 'your-model-id'
node context-compression-plugin/evaluate.js ./compression-report.json
```

The evaluator rotates execution order over 14 fixed tasks and opens a fresh session for each arm and task. It runs eight variants: baseline, each strategy alone, all three, and all three with each strategy omitted in turn. Its benchmark patch disables automatic compaction while keeping the backend available for explicit summaries. Use a standard SDK composition with the default pruner settings and a new report path.

The report gives exact-answer success rates for the first turn and follow-up, failures, strategy triggers, and provider-reported total and uncached input. Summary usage and elapsed time are reported separately, and summary tokens count toward the variant total. `contributions` reports each solo variant minus baseline and the full variant minus its matching omission. Token and cache deltas are null when either comparison arm has incomplete coverage. A shorter context can reduce uncached input even when changes to its prefix reduce cache reuse. Provider cache policies and warm-up affect the measurements.

The two middle-evidence cases record the actual answers and verify disappearance of the authoritative evidence. One loses a unique failure code. The other loses a timeout override while retaining a misleading default. A correct guess still counts as evidence loss when the authoritative line is absent.

The evaluator writes the report and exits nonzero if required paths fail, fewer than two losses are verified, or baseline and all-on lack complete input and cache-read counts. Run `node --test --test-name-pattern '^B2:' assignment/tests/acceptance.test.js` from the repository root to check restart and resume for each strategy with a fixed model response.
