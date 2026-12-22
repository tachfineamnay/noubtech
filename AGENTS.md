# Noubatech

## Graphify

- From the repo root, use the Graphify skill and start codebase investigations with `graphify query "<question>"` if `graphify-out/graph.json` exists. Use `graphify path "<A>" "<B>"` for relationships, `graphify explain "<symbol>"` for a focused lookup, and the report for a broader overview. Verify relevant findings in the source.
- Create or refresh the local code graph with `graphify extract . --code-only`. Run `graphify cluster-only . --no-label` to regenerate the report and HTML locally. The graph includes source code and tests. Read project documentation directly when needed.
- Keep `graphify-out/` local. If the CLI is unavailable, continue with source search and note that the graph could not be refreshed.

## Ponytail

- For coding tasks, apply the installed **Ponytail** workflow from `engineering-suite-ponytail` in its default `full` mode unless the user chooses another level.
- Trace the affected flow and its callers, then reuse existing code, standard libraries, or native platform features before adding dependencies or abstractions. Keep changes focused and run the smallest relevant check. Preserve validation, security, accessibility, and data integrity.
