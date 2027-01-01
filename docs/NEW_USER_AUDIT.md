# What can a newcomer do with Kujo MCP?

31 December 2026 · [Public endpoint health](https://mcp.kujolang.ai/health) · source `ebb4ea2` · server 0.2.0 · catalog 1.3.1 · Kujo 1.12.0

**Start with the first ten minutes.** Someone who knows the name of a package can already get a useful answer. Someone asking “How do I write my first program?” gets content production tools. Fix the broken browse path, publish a minimal runnable example and make task recommendations lead directly to that kind of result. Keep the public server read-only.

This covers the public Kujolang.ai server. The reusable MCP framework, local repository servers and authenticated Ability execution have different jobs. The [earlier roadmap](MCP_ONBOARDING_ROADMAP.md) proposed relevance tests and quickstarts. Both now exist. This audit updates priorities without assuming every earlier release gate passed.

## Available today

The hosted overview, health response and local Worker agreed on snapshot `03ed48c68ccbb35dc038ad4014e2faed86cf1b4abab9682bccbfbdaa84a47f5c`. The [catalog](../data/catalog.json) contains 69 projects (16 primitives, 37 tooling, 11 showcases, 5 factories), 135 agent skills and 45 workflows. Workflow labels describe local previews. Of those, 41 explicitly say “production capable with limitations.”

| User question | Existing tool | Where the answer ends |
| --- | --- | --- |
| What is Kujo? | `get_kujo_overview` | Runtime, release link, counts, installer, discovery hints. No first program. |
| What can I browse? | `list_ecosystem` | Kind and category filters, 100 by default, 200 maximum. No continuation or matching total. |
| What solves this problem? | `search_kujo_catalog` | Ranked items, scores and matched terms. A word match can be incidental. |
| Is this the right package? | `get_catalog_item` | Known slug, title or URL to metadata, scope, version, install text and sources. No general API reference. |
| Which pieces go together? | `recommend_kujo_stack` | Up to 12 search hits. The caller must infer roles, dependencies and what to skip. |
| How do I install it? | `get_installation` | Default maps to core. Named groups are core, agent, ai, quality, showcases and operating. All combines group members. Returns commands for review. |
| Can I try it now? | `get_kujo_quickstart` | Agent approval, deterministic Eval and WebOps review. Includes prerequisites, pinned sources, steps and expected smoke results. A hosted approval query for 1.11.0 returned “unverified” against 1.12.0. |
| What about websites? | `list_webops_capabilities` | Dedicated topical search and browsing across 38 webops-prefixed records. Other domains use general discovery. |

The [registry](../src/registry.kujo) also defines ten resources (overview, three collections, installation, safety, recipe index and three recipes) and three prompts (`choose_kujo_stack`, `plan_kujo_adoption`, `discover_webops`). Keep each essential path usable in a tools-only client.

**Workaround today.** For a complete inventory, call `list_ecosystem` separately with each singular kind (`project`, `skill`, `workflow`) and `limit: 200`. For a first agent demo, call `get_kujo_quickstart` with `{"recipe":"agent-approval","kujo_version":"1.12.0"}`, inspect the supplied sources and run the smoke check locally. The server cannot see whether it passed.

## Evidence from first-use tasks

Hosted spot checks confirmed that the advertised category `Workflow` returns zero items, while `kind: "workflow"` returns a record at limit one. The omitted category `Factories` also returns a record. The offline [probe](../scripts/audit-onboarding.mjs) reproduces the discrepancy with full counts of 0, 45 and 5. A single unfiltered call at maximum limit silently leaves out 49 records.

Run `node scripts/audit-onboarding.mjs` from the repository root. It exercises the generated Worker locally. Search and recommendation returned the same ordered top three (or fewer) **on all 12 inputs** at equal limits. Both use [the same ranking function](../src/catalog.kujo). The table abbreviates ranked output to the first hit unless noted.

| Exact input | Observed result | Useful next step |
| --- | --- | --- |
| hello world | Empty | Offer a first-program recipe |
| write my first Kujo program | videoops-first-party-asset-discovery | Route to language basics |
| install Kujo on Windows | kujo-cmd | Give reviewed platform guidance or state what is unverified |
| kujo command not found | kujo-cmd | Distinguish missing runtime from shell path issues |
| read a CSV file | kujo-runledger-workflows | Cite a tested example or decline the match |
| build a REST API | kujo-crud-api-workflows, then crud-api | Lead with the runnable showcase, mark the skill optional |
| send an email | email | Keep this good match, link a preview with delivery disabled |
| chat with my PDFs | ai-chat | Explain document ingestion and retrieval prerequisites |
| build a static site from Markdown | website-cloner, then kujo-ssg-workflows | Prefer ssg for authoring new sites |
| add a human approval step to my agent | leash | Link the existing agent-approval demo |
| check my website for accessibility | lens | Link webops-review and explain manual checks |
| build a native Android game | kujo-opencode, kujo-grokbuild, presentations | Say no reviewed path was found |

The existing `node tests/search_relevance_test.mjs` suite passed all 31 cases with native and Worker parity. These additional prompts test different wording and user outcomes. They are a diagnostic sample, neither traffic data nor a population success rate. No client installs, recipe execution or operator analytics were part of this review.

## Delivery plan in priority order

Each row is a separately reviewable change. Sizes indicate relative effort. Start A and B together. C needs B's recipe links. D can use the same reviewed source format. Promote the probe cases to assertions as the intended answers ship.

| Order and owner | Change | Acceptance test |
| --- | --- | --- |
| A · catalog maintainers · small | Generate valid categories from records. Keep Workflow as a compatibility alias for the workflow kind. Expose kinds separately. Add matching total, has-more and a revision-bound continuation cursor to listing. | Every advertised filter returns data. Conflicting filters never broaden results. Traverse all 249 unique records exactly once at page sizes 1, 100 and 200. A changed snapshot requests a restart. |
| B · runtime and docs · small | Add a first-program recipe to [quickstarts](../src/quickstarts.kujo) and make it the overview's first suggestion. Include version check, file contents, local run command, expected stdout, cleanup and missing-command recovery. Show separate paths for installed and new users. | A clean supported machine and one with Kujo installed both print the expected line. An unknown OS or version gets explicit uncertainty. No SDK, provider key or cloned showcase required for the program. |
| C · discovery maintainers · medium | Keep search broad. Give recommendations reviewed intent mappings, one primary runnable component, optional skills, rationale, prerequisites, profile coverage and recipe ID. Prefer exact intent over incidental terms. Add a no-reviewed-match outcome and one clarifying question for ambiguous tasks. | REST returns crud-api before its skill. Markdown chooses ssg. Approval and accessibility link existing recipes. Android returns no endorsed stack. Preserve legacy fields and all 31 tests. |
| D · docs and package owners · medium | Add task cards for REST, static sites and local document Q&A in that order. Include input, output, offline or provider requirements, side effects, stop condition and known errors. Link cards from exact records and expose through quickstarts. | Each owner runs the example from a clean checkout at pinned versions. Refresh checks fail on missing slugs, stale pins or changed smoke output. No silent network or paid-provider requirement. |
| E · language docs · medium | Pilot versioned documentation lookup for syntax, files, CSV, package management and common errors. Start with reviewed excerpts and permalinks. Add `search_kujo_docs` only if the catalog and cards still cannot answer these questions. | Each answer cites a matching release and tested snippet or explicitly abstains. No arbitrary URL fetching. Compare against the same tasks before adding the tool. |

### Example target interaction

> I want to build a REST API. I have Kujo installed.

One recommendation should identify `crud-api` as the example, say what it demonstrates, identify `kujo-crud-api-workflows` as optional agent help, and give the next recipe call once published. The recipe should start a local demo with disposable data, check one response and explain shutdown. If setup fails, return a version-specific troubleshooting link. The agent should never need to infer that installing a skill creates an API.

### Release decision

- **Before merging** run the original parity suite plus the new cases on native and generated Worker. Check old clients still parse additive fields. Keep exact lookups and filtered searches stable. Test empty and unsupported requests separately.
- **Before publishing** try tools-only and resource-capable clients. Record client version, protocol and whether a new user can reach expected output without outside instructions. Proposed pilot threshold is four of five newcomers within ten minutes. Record where each person stops.
- **After publishing** compare complete 28-day windows for valid empty searches, lookup misses and recipe calls with denominators. Respect telemetry opt-outs. Count successful local runs only in the observed pilot. A low empty rate alone can reward irrelevant answers.
- **Defer** adding more domain-specific list tools, broad installation automation and a compatibility engine. Reconsider after collecting repeated failures that the smaller changes cannot resolve.
