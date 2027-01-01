# Public MCP onboarding hardening · 2026-12-31

Repository `kujolang/kujolang-mcp` on `feat/mcp-onboarding`. Baseline `34687184eee8e5c22c6cd643a47168288fabc1ab`, clean. Verified code HEAD `4fb8ed6437900a9335516a7d57e2d29794916ec2`. This pass covers the five onboarding changes in the read-only catalog server, including generated Worker, native tool dispatch and local example checks. It excludes deployment, unrelated framework internals and historical analytics.

## Findings and fixes

All findings have high confidence from direct reproduction or control flow. The tests listed below exercise both the new behavior and previous contracts.

| ID | Priority | Area | Finding | Evidence | Action | Status |
| --- | --- | --- | --- | --- | --- | --- |
| H1 | P0 | Task selection | An incidental PDF mention or multiple distinct goals endorsed a single recipe. | “create a PDF invoice” returned document-qa. “build a REST API and a static site” selected REST by array order. | Require retrieval language for PDF and exactly one matching route. Keep candidates and clarification when ambiguous. Multiple phrases within one route still count once. | Fixed |
| H2 | P1 | Version guidance | Catalog versions appeared beside instructions for a different package release. | Eval 2.0.0 links to the 1.1.0 demo, Lens 1.2.1 to 1.1.1 and Agents SDK 1.1.4 to 1.1.3. | Expose recipe_package_version on linked items and reviewed stacks. Direct users to the pinned demo on mismatch. | Fixed |
| H3 | P1 | Worker dispatch | Validation built an entire throwaway page or ranked a full search even on a reviewed route. | Previous catalogPage and dispatchTool called baseTool before replacing results. | Keep pinned template validation and send validated values directly to the page and stack handlers. Avoid rendering doc results just to choose recovery. | Fixed |
| H4 | P1 | Online examples | The smoke runner polled an accumulating log, could race cleanup and checked only a suffix of the Q&A command. | server.kill returned before child close and the test supplied its own hash provider. | Consume readiness lines, check process state, wait for close even on failure, compare setup and query commands with independently executed arguments. | Fixed |

H1 and H2 change `src/recommendations.kujo`, `src/registry.kujo` and the generated data used by `src/cloudflare/catalog-tools.js`. The relevance suite adds two ambiguous cases and a single-route limit-one case. Worker contracts compare package pins against all seven recipes. H3 also updates `scripts/generate_worker.kujo`, adds adapter hashes to the receipt, skips unnecessary native cursor comparisons in `src/catalog.kujo` and tests filtered replay, changed page sizes and invalid arguments. H4 is confined to `tests/recipe_smoke_test.mjs`.

## Measurements

Local Node 26.12.1 Fetch emulation on macOS x64, Intel i7-9750H. Three alternating baseline and final runs using the same extended benchmark, 10 warmups and 100 measured samples per case per run. Times are medians of run medians with the range of those medians. Other checks shared the host. No production latency or memory claim.

| Measure | Baseline | Final |
| --- | ---: | ---: |
| REST task, ms | 0.962 (0.935–1.442) | 0.138 (0.127–0.168) |
| 200-item page, ms | 4.395 (4.382–11.579) | 4.502 (4.136–9.757) |
| REST response bytes | 5,488 | 5,558 |
| 200-item page bytes | 428,262 | 428,262 |
| tools/list bytes | 6,765 | 6,765 |
| Worker file bytes | 874,236 | 874,125 |

The REST task still returns the same primary package and optional skill. The extra 70 bytes carry the version in both MCP representations. Listing timing overlaps substantially. The measurable structural change there is removing one discarded projection and serialization. Bytes measure context volume. Token counts, isolated heap use and build time were not measured. Keep the existing Worker size limit and deterministic generation gate. Revisit the limit only with new measurements and a reviewed reason.

## Coverage and compatibility

- **0–4** Traced catalog, registry, reviewed routes, generation and Fetch paths. H3 removes redundant work without a cache. Page size remains bounded at 200. H4 addresses subprocess lifetime.
- **5–7** Reviewed tool registration, prompts, short recipe index, detail retrieval, error recovery and repeated page requests. Retained text plus structured output for client compatibility. No model calls, model replay or agent handoffs in these paths. H1 reduces misleading next calls. H4 avoids accumulating full startup output.
- **8–10** Public tools still return reviewed data only. No new file access, network actions, shell execution or state. Only the separately invoked online test clones releases and runs local demos. It checks source pins before running them and keeps the API on loopback. No security certification is implied. Cursor replay is deterministic. Existing tool names, input schemas, CLI, configuration, environment, transport and catalog formats remain unchanged. Consumers should accept the additive recipe field and generation receipt keys. Ambiguous tasks can now return candidates without recipe IDs.
- **11–13** No dependency changes. Kujo 1.12.0, the reviewed website snapshot, framework template and locked npm packages remain the inputs. CI already runs both expanded test suites. No timing threshold on shared runners. The online release test remains separate from offline checks.
- **14–16** README explains ambiguity and version selection. The earlier user audit remains historical. Removed the redundant generated list function, retained aliases, existing search recovery, versioned pins and dual response representations.
- **17–18** Implemented H1–H4, regenerated the Worker and checked the following commands. No changes required to other Kujo repositories.

## Verification receipt

From the repository root with Kujo 1.12.0 first on PATH, KUJO_BIN pointing to that binary and KENNEL_BIN pointing to Kennel 1.2.2. Dependencies had already been installed. Baseline and final checks used the same commands unless marked otherwise.

```sh
kujo run server.kujo --interpreter --self-check
kujo run tests/run_all.kujo --interpreter
node --check dist/worker.js
node --check tests/production_catalog_test.mjs
node tests/docs_test.mjs
node tests/worker_contract_test.mjs
for name in native_http config_failures search_relevance analytics dashboard history clients hardening_http native_auth
do
  node "tests/${name}_test.mjs"
done
python3 tests/analytics_storage_test.py
node benchmarks/worker_benchmark.mjs
node benchmarks/selection_benchmark.mjs

# Final release checks
node tests/recipe_smoke_test.mjs
kujo run scripts/sync_catalog.kujo --interpreter -- --site ../../kujolang.ai --check --json
kujo run scripts/generate_worker.kujo --interpreter
git diff --exit-code -- dist
git diff --check

# Paired benchmark reproduction using the final harness
git show 3468718:dist/worker.js > "$T/before.js"
for i in 1 2 3
do
  WORKER_PATH="$T/before.js" node benchmarks/worker_benchmark.mjs
  node benchmarks/worker_benchmark.mjs
done
```

All listed checks passed. Baseline and final had 31 native assertions, 15 documentation cases and 271 HTTP comparisons each. Relevance parity grew from 43 to 46 cases. All seven recipe contracts passed and the three pinned online demos ran from clean checkouts. The catalog matched 249 entries and regeneration produced no diff. For benchmark reproduction set T to a temporary directory. The baseline Worker was copied from the clean starting checkout.

## Remaining work

**Needs more evidence.** Hosted latency, deployed parity and real newcomer completion rates require a release and observed sessions. The production test was syntax checked only. No P0 or P1 item remains from this pass. No cross-repository action is required.
