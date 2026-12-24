# Changelog

## [0.2.1] — 2026-12-24 — Keep the footer out of the AI's tools

- The footer's MCP tool is now marked as not for the model, so the AI cannot see
  or call it, and the server lists no resources. The footer itself is unchanged.

## [0.2.0] — 2026-12-24 — A real status line in the Codex footer

- **New: `scripts/statusline-mcp.cjs`** draws the Codex footer through Codex's
  official custom status line (`/statusline` → Choose a status line provider).
  Same fields, order and look as claude-pacer: topic, 5h, 7d (bar, `┃`, percent,
  time to reset), Ctx, model·effort. Display only; no hooks needed. The README
  used to say this was impossible, which is no longer true.
- **Fixed: context could read far above 100%** (407% was seen). It added up every
  call in the thread; it now shows what is in the context window, the same
  number as Codex's `/status`.
- `pacer.cjs` prints the same line as the footer and fills in the topic, model
  and effort by itself.
- **Fixed: `usage-verdict.py` could answer from months-old numbers.** The plugin
  hook and the manual command save to different folders; the verdict now reads
  the newer one, and answers NO-DATA when the saved window ended long ago.
- `CODEX_HOME` is respected everywhere.
- Add `tests/test_statusline.js`.

## [0.1.3] — 2026-11-14 — Docs: README quality pass

- README: added Requirements & cost, a Quickstart with expected results, a support line, Limitations, a related-tools line and a toolbox link; footer Support section.
- README.zh-TW: now mirrors the English README (quickstart, requirements, limitations).
- No code changes; `plugin.json` version is unchanged, so installed plugin caches are unaffected.

## [0.1.2] — 2026-11-03 — Add CLAUDE.md bridge to AGENTS.md

- Add a root `CLAUDE.md` containing only `@AGENTS.md`, so Claude Code versions that
  read only `CLAUDE.md` pick up the same development notes. No code changes.

## [0.1.1] — 2026-08-17 — Version bump so Codex re-materializes the plugin cache

- No code changes. Codex never runs a local plugin's source directory: it runs a
  version-keyed materialized cache under
  `~/.codex/plugins/cache/<marketplace>/codex-pacer/<version>/`, and a plain
  session start does not refresh it. Fixes shipped into the source directory —
  including 0.1.0's `cmd /c` Windows hook fix — were therefore never loaded, and
  `/hooks` trust was being granted against the stale cached definitions.
- Upgrading (and any future hooks change) requires all three steps: bump the
  `version` in `.codex-plugin/plugin.json`, run
  `codex plugin add codex-pacer@<marketplace>`, then re-trust via `/hooks` in the
  TUI if the hook definitions changed.

## [0.1.0] — 2026-08-17 — Codex port of claude-pacer, with a hardened budget-guard

- Port claude-pacer to Codex lifecycle hooks and plugin packaging.
- Read Codex `token_count` transcript events and support variable quota windows.
- Replace Claude headless continuation with `codex exec resume --last`.
- Keep the cached quota window when the newest `token_count` event carries no
  `rate_limits`. Preferring such an event both suppressed the warning and
  overwrote the last good snapshot, so the fallback was destroyed too; the
  previous window is now carried forward and marked so it never re-enters the
  history series as a fresh sample.
- Validate numbers instead of truthiness: a non-numeric `resets_at` used to reach
  the message as `NaN min (Invalid Date)`, and a non-numeric `rearm_min` in
  `config.json` made every re-arm comparison false, warning on every prompt.
- Tolerate a `guard-state.json` that is valid JSON but not an object (assigning to
  a primitive threw under strict mode and the warning was silently swallowed), and
  prune session entries untouched for over 24h so the file cannot grow unbounded.
- Windows: prefix the hook command with `cmd /c` so `%PLUGIN_ROOT%` expands. Codex
  runs hooks under PowerShell, which leaves the token literal — node then exits 1
  with MODULE_NOT_FOUND and the only symptom is an undiagnosable "hook Failed".
- Add `tests/test_guard.js`: 13 cases run the real hook as a child process with
  `CODEX_PACER_DIR` pointed at a temp dir, so live state is never touched.
