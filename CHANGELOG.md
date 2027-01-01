# Changelog

## 0.3.0 — 2027-01-01

- Start with Hello World or try a local REST API, Markdown site or document Q&A demo. Seven quickstarts include pinned sources, prerequisites and smoke checks.
- Search Kujo 1.12.0 documentation for language examples and setup errors with `search_kujo_docs`.
- Browse all categories with revision-bound pagination and the Workflow alias.
- Distinguish reviewed stacks from candidates. Show optional skills, install profiles and pinned recipe versions. Clarify ambiguous tasks.
- Avoid redundant Worker searches and page serialization. Verify generated recipes against clean checkouts.

- Rank catalog search and recommendations with whole-word evidence and reviewed synonyms. Keep WebOps browsing separate from topical results.
- Add actionable lookup, search and recommendation recovery with bounded error attribution.
- Add the read-only quickstart tool and resources for agent approvals, deterministic Eval and WebOps review.

## 0.2.0 — 2026-10-23

Hardened preview: bounded Worker body streaming and JSON parsing, strict native configuration, shared native quotas, catalog identity validation, native/Worker numeric and Unicode parity, compact deterministic search results, pinned generation inputs and release evidence. Unknown config keys and decimal/exponent request IDs now fail explicitly. Tool integer arguments accept whole numeric values. Requires Kujo 1.9.0 or later; the upstream decimal precision fix is tracked separately from the hosted JavaScript Worker.

## 0.1.0 — 2026-10-22

First tagged preview release of the read-only Kujolang ecosystem catalog server, including native HTTP and Cloudflare Worker implementations, catalog provenance, seven tools, six resources and three prompts. Preserves the documented protocol, configuration and operational boundaries.
