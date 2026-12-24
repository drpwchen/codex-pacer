# codex-pacer

A usage status line in the Codex footer, a native budget-guard hook, and GO/PACE/STOP verdicts.

[繁體中文說明](README.zh-TW.md) · [Toolbox overview (blog)](https://drpwchen.com/posts/my-ai-toolbox/)

Try the rendering without installing anything: `node scripts/pacer.cjs --demo` (see Quickstart).

```text
Refactor auth middle… │ 5h ▓▓▓┃░░░ 42%·2h54m │ 7d ▓▓▓┃▓░░ 71%·3d4h │ Ctx 147k │ GPT-6.2 Sol·high
```

Topic, 5h and 7d usage (bar, elapsed-time marker `┃`, percent used, time to reset), tokens in context, model and reasoning effort. Bar past `┃` = burning faster than the clock. Windows your plan does not have are not shown.

This is a Codex port of [claude-pacer](https://github.com/drpwchen/claude-pacer). It keeps the reset arithmetic and pacing behavior, but uses Codex's own lifecycle hooks, transcript events, plugin data directory, and `codex exec resume` command. The line looks the same as claude-pacer and [agy-pacer](https://github.com/drpwchen/agy-pacer).

## Requirements & cost

Node.js and Python 3 (stdlib only, no npm or pip packages), plus the Codex CLI. Works on Windows, macOS and Linux. The status line needs a Codex CLI with custom status line providers (`codex features list` shows `tui_extensions_statusline`; tested on 0.180.0) and only Node.js. The usage numbers come from Codex itself, so you need a plan that reports them. No accounts, no API keys, no network calls, free (MIT).

## Status line in the footer

This part is display only: no hooks, nothing injected into the conversation. The AI cannot see or call the footer's tool. As with any MCP server, Codex then offers the AI its own generic MCP resource tools (`list_mcp_resources` and similar); this server lists nothing there.

```bash
git clone https://github.com/drpwchen/codex-pacer.git
codex mcp add pacer -- node /absolute/path/to/codex-pacer/scripts/statusline-mcp.cjs
```

Then start a new Codex session, open `/statusline`, choose **Choose a status line provider**, and pick **codex-pacer**. Or set it in `~/.codex/config.toml` (inside the `[tui]` table):

```toml
[tui]
status_line_provider = { server = "pacer", tool = "statusline" }
```

To go back: `/statusline` → **Default status line**, then `codex mcp remove pacer`.

Optional settings go in `~/.codex/codex-pacer/config.json`; the keys are the same as claude-pacer: `topic`, `topic_chars` (20), `context`, `context_display` (`tokens` / `pct`), `context_yellow` / `context_red` (200000 / 400000), `model`, `bar_width` (6), `display` (`bar` / `number`), `labels`, and `tier` (`full` / `compact` / `minimal`).

## Quickstart

```bash
git clone https://github.com/drpwchen/codex-pacer.git
cd codex-pacer
node scripts/pacer.cjs --demo
node scripts/pacer.cjs
python3 scripts/usage-verdict.py
```

On Windows, use `python` instead of `python3`. `--demo` prints a sample status line (window labels, usage bars, context, model). The last two commands read your most recent Codex session: the first prints the status line, the second prints GO / PACE / STOP and exits 0 / 1 / 2 (3 = NO-DATA, e.g. no Codex session found yet).

> 🧋 Saved you some time? [Buy me a drink](https://drpwchen.com/en/support/).

## Components

- `scripts/statusline-mcp.cjs`: the footer. A small stdio MCP server that Codex asks for the line; it also saves the usage windows for the verdict.
- `scripts/pacer.cjs`: reads the latest Codex `token_count` event, prints quota/context status, and persists a snapshot.
- `scripts/budget-guard.cjs`: native `UserPromptSubmit` and `PostToolUse` hook that injects pacing guidance at 85% and 93%.
- `scripts/usage-verdict.py`: returns GO (0), PACE (1), STOP (2), or NO-DATA (3).
- `skills/codex-pacer/SKILL.md`: lets Codex invoke the status and verdict workflow when relevant.

No npm or pip dependencies are required. Node.js, Python 3, and Codex CLI are enough.

## Install as a local plugin

Place this directory at `<marketplace-root>/plugins/codex-pacer`, add a `codex-pacer` local-source entry to `<marketplace-root>/.agents/plugins/marketplace.json`, then run `codex plugin marketplace add <marketplace-root>` and `codex plugin add codex-pacer@<marketplace-name>`. Start a new Codex thread after installing, then run `/hooks` and trust the two plugin hooks.

Codex runs a version-keyed materialized copy of the plugin, not this directory. After editing any plugin file, bump the `version` in `.codex-plugin/plugin.json` and run `codex plugin add codex-pacer@<marketplace-name>` again, or your changes will never load; if `hooks/hooks.json` changed, also re-trust via `/hooks`.

## Run manually

Useful flags:

```bash
node scripts/pacer.cjs --json
node scripts/pacer.cjs --transcript /path/to/rollout.jsonl
node scripts/pacer.cjs --demo
python3 scripts/usage-verdict.py --json
```

The plugin hook stores its state in Codex's plugin data directory, everything else in `~/.codex/codex-pacer/`. The verdict reads whichever is newer. Override with `CODEX_PACER_DIR`.

## Codex differences

Codex does not run a status line command. It asks an MCP server for a small UI tree (`tui.status_line_provider`), which is what `statusline-mcp.cjs` is. Codex plans may expose one or two windows with varying durations; labels come from each event's `window_minutes` instead of assuming fixed 5h/7d windows. Transcript JSONL is convenient but not a stable public hook interface, so parse failures degrade to NO-DATA without blocking Codex.

## Auto-resume

The optional scripts in `extras/` wait until the recorded reset, then run:

```bash
codex exec resume --last "Read handoff.md and continue the task."
```

## Limitations

- Codex does not tell providers the terminal width, so the line cannot switch to a compact form by itself the way claude-pacer does: it shortens the topic and wraps to a second row (the first row then ends with a `│`). Codex may cap the footer at two rows; below about 50 columns the context and model can be cut off. Set `"tier": "compact"` if your panes are always that narrow.
- The topic is Codex's own thread name, so it appears after the first message.
- The hook, `pacer.cjs` and the verdict depend on Codex's transcript JSONL, which is not a stable public interface. If the format changes you get NO-DATA, not a guess.
- The guard injects pacing guidance into the model's context; it cannot force Codex to stop.
- Hooks must be trusted once via `/hooks`, and edits to plugin files only load after a `version` bump and re-install (see above).

## Related tools

[claude-pacer](https://github.com/drpwchen/claude-pacer) — the original for Claude Code. [agy-pacer](https://github.com/drpwchen/agy-pacer) — for Antigravity CLI.

## License

MIT. Derived from claude-pacer by Po-Wei Chen.

## Support 支持

If this tool helped you, you can [buy me a drink](https://drpwchen.com/en/support/) 🧋
覺得這個工具有幫助嗎？歡迎[請我喝飲料](https://drpwchen.com/support/)。
