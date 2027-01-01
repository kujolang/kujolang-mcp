# Kujo MCP 0.3.0 feature analytics hardening

## Repository and baseline (phases 0–1)

The review covered the hosted analytics path in kujolang/kujolang-mcp on
`fix/feature-analytics`, from clean main `722a8dec48ceeeda7cdcedba6d0b8a15d79a60ac`
to verified code `3f4c42be713d281ff18e84ec68ee72037447d776`. The Kujo generator
uses the sibling MCP package and embeds the browser bundle and telemetry in
the Worker. D1 stores aggregate counts. R2 holds daily backups.

The original analytics, clients, dashboard, history and storage tests passed.
New fixtures reproduced a mixed-case opt-out recording a row, missing partial
coverage messaging and InvalidCharacterError on a Unicode page boundary.
The baseline benchmark also recorded a false empty search.

## Findings and changes

| ID | Priority | Area | Finding | Evidence | Action | Status |
|---|---|---|---|---|---|---|
| A1 | P1 | Collection | Literal comparison ignored Off | clients_test recorded one row | Normalize the telemetry header before collection in telemetry.js | Fixed |
| A2 | P1 | History | btoa rejected Unicode JSON | history_test failed at row 500 | Escape non-ASCII JSON units in analytics-history.js and check decoded lengths by code point | Fixed |
| A3 | P2 | Quality | A skipped documentation lookup returned zero and counted as a miss | Five-call replay and clients_test | Keep successful response and version status in telemetry.js, omit search dimensions | Fixed |
| A4 | P2 | Reporting | Missing coverage looked like zero usage | dashboard_test with absent marker and earlier dates | Hide uncovered panels, flag partial dates in dashboard.js and document interpretation in ANALYTICS.md | Fixed |
| A5 | P2 | Storage | Repeated marker lookup for every feature | 18 statements for multi-example docs | Group feature upserts in telemetry.js and assert one feature statement in clients_test | Fixed |
| A6 | P3 | Reporting | Inherited property names interfered with addition | Synthetic constructor label in dashboard_test | Use dictionaries without inherited keys in dashboard.js | Fixed |

## Performance and efficiency (phases 2–6, 16)

Two local runs per revision on Node 26.12.1 with fresh in-memory SQLite and
all five migrations gave identical counts each time. List, recommendation,
quickstart, matched docs and skipped docs changed from 12/14/10/18/12 to
9/11/8/11/8 statements. Total fell from 66 to 47 in five batches. Three
statements reflect omitted inapplicable metrics. The remaining reduction
comes from grouping. Response SHA-256 for both versions was
`adc24b0a42f183bbb7af90326d870553a413ec22abec28ada1a8a543d4261c7f`.
Worker grew from 879887 to 881009 bytes, dashboard from 12697 to 12971 bytes.
No comparative CPU, memory, network latency or token savings measured.
Registration, tool output and prompt context are unchanged. No extra model
calls, retries, handoffs or dependencies. Legacy counters retain independent
migration guards. Removing those would break staged upgrades.

## Reliability, security and compatibility (phases 7–11, 14–15)

Each request still uses one asynchronous batch. Feature groups bind at most
65 parameters. SQLite tests exercise pre-migration counters and post-migration
aggregation. Existing failure isolation, opt-out and privacy fixtures pass.
Only reviewed labels enter feature rows. No new request content is stored.
Dashboard date checks use UTC before grouping. Filtered views retain their
existing instructions. The 501-row test covers JSON export and daily backup
across a 128-code-point boundary. Older base64 JSON cursors remain readable.

No public MCP API, CLI, schema, file format, configuration, environment or
dependency changes. Regenerated the dashboard and Worker with checksums.
Analytics consumers may see fewer empty searches and fewer opted-out calls
after rollout. Prior aggregates remain unchanged. Example prompts and
client setup need no changes.

## Verification receipt (phases 12–13, 17–18)

Passed locally with Kujo 1.12.0 and Kennel on the test path. The baseline
file below is the saved pre-change Worker, reproducible from the starting SHA.

```sh
for t in analytics clients dashboard history; do node tests/${t}_test.mjs; done
python3 tests/analytics_storage_test.py
npm run build:dashboard
kujo run scripts/generate_worker.kujo --interpreter
git diff --exit-code --stat
kujo run server.kujo --interpreter --self-check
kujo run tests/run_all.kujo --interpreter
node --check dist/worker.js
node --check tests/production_catalog_test.mjs
node tests/docs_test.mjs
node tests/worker_contract_test.mjs
for t in native_http config_failures search_relevance analytics dashboard history clients hardening_http native_auth; do node tests/${t}_test.mjs; done
python3 tests/analytics_storage_test.py
for name in worker selection; do node benchmarks/${name}_benchmark.mjs; done
node benchmarks/feature_analytics.mjs "$T/base.mjs"
node benchmarks/feature_analytics.mjs dist/worker.js
git diff --cached --check
```

All five Kujo assertion files passed, as did 15 documentation examples.
Repeat generation left a clean diff. Production catalog syntax was checked
only. No deployment or remote D1/R2 operations in this pass.

## Cross-repository follow-ups and remaining work

No required cross-repository changes or open P0–P3 findings in this scope.
Live performance needs production evidence. Rewriting historical counts is
not warranted because stored aggregates cannot reconstruct individual calls.
