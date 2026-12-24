# Codex Pacer development notes

- Keep runtime dependency-free: Node.js CommonJS and Python stdlib only.
- Treat Codex transcript JSONL as unstable input. Ignore unknown events and fail to NO-DATA without interrupting Codex.
- Hook output must use `hookSpecificOutput.additionalContext` and the incoming event name.
- Do not assume fixed 5h/7d windows; derive labels and reset arithmetic from `window_minutes` and `resets_at`.
- `scripts/render.cjs` is the only layout code (footer and `pacer.cjs`). Segments, order, bar math and colors must stay identical to claude-pacer's `statusline.cjs`; agy-pacer follows the same line.
- `scripts/statusline-mcp.cjs` is a Codex status line provider (official: `tui.status_line_provider`, MCP `openai/ui` entrypoint). The protocol is documented in Codex's bundled `create-statusline` skill. Snapshots carry no terminal width. It must never error: a failed read stops the footer until the user reselects it.
- The footer is display only. It must stay installable without the plugin and its hooks.
- Context = `last_token_usage`, never `total_token_usage` (a running total; it showed 407%).
- Keep Windows, macOS, and Linux commands working.
- Verify with the plugin and skill validators, `node scripts/pacer.cjs --demo`, `node tests/test_statusline.js`, `node tests/test_guard.js`, a synthetic transcript, and synthetic hook stdin.
