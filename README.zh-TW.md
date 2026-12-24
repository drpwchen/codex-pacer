# codex-pacer

Codex 畫面最下面的用量狀態列、原生額度警戒 hook，以及 GO／PACE／STOP 配速判定。

[English README → README.md](README.md) · [工具箱總覽（blog）](https://drpwchen.com/posts/my-ai-toolbox/)

不用安裝就能預覽顯示：`node scripts/pacer.cjs --demo`（見快速開始）。

```text
Refactor auth middle… │ 5h ▓▓▓┃░░░ 42%·2h54m │ 7d ▓▓▓┃▓░░ 71%·3d4h │ Ctx 147k │ GPT-6.2 Sol·high
```

對話主題、5h 和 7d 用量（長條、時間進度記號 `┃`、已用百分比、多久重置）、目前對話的 token 數、模型與推理強度。實心條超過 `┃`＝燒得比時鐘快。方案沒有的視窗不顯示。

這是 [claude-pacer](https://github.com/drpwchen/claude-pacer) 的 Codex 移植版。核心的重置時間判斷與配速邏輯保留，但整合層改用 Codex lifecycle hooks、session transcript 事件、plugin data 目錄與 `codex exec resume`。這一行的樣子和 claude-pacer、[agy-pacer](https://github.com/drpwchen/agy-pacer) 相同。

## 環境與成本

需要 Node.js、Python 3（只用標準庫，不需 npm 或 pip 套件）與 Codex CLI；Windows／macOS／Linux 都能跑。狀態列需要支援自訂狀態列的 Codex CLI（`codex features list` 看得到 `tui_extensions_statusline`；在 0.180.0 測過），而且只要 Node.js。用量數字由 Codex 提供，所以你的方案要有回報這項資料。不需帳號、不需 API key、沒有網路呼叫，免費（MIT）。

## 畫面最下面的狀態列

這一部分只有顯示：不裝 hook，也不會插話進對話，AI 看不到也叫不到它的工具。和加任何 MCP server 一樣，Codex 會給 AI 自己通用的 MCP 資源工具（`list_mcp_resources` 這類）；本程式在那裡不列任何東西。

```bash
git clone https://github.com/drpwchen/codex-pacer.git
codex mcp add pacer -- node /完整路徑/codex-pacer/scripts/statusline-mcp.cjs
```

然後開一個新的 Codex，打 `/statusline`，選 **Choose a status line provider**，再選 **codex-pacer**。也可以直接寫進 `~/.codex/config.toml`（放在 `[tui]` 那一段裡）：

```toml
[tui]
status_line_provider = { server = "pacer", tool = "statusline" }
```

要改回來：`/statusline` → **Default status line**，再跑 `codex mcp remove pacer`。

選用設定放 `~/.codex/codex-pacer/config.json`，鍵名和 claude-pacer 相同：`topic`、`topic_chars`（20）、`context`、`context_display`（`tokens`／`pct`）、`context_yellow`／`context_red`（200000／400000）、`model`、`bar_width`（6）、`display`（`bar`／`number`）、`labels`、`tier`（`full`／`compact`／`minimal`）。

## 快速開始

```bash
git clone https://github.com/drpwchen/codex-pacer.git
cd codex-pacer
node scripts/pacer.cjs --demo
node scripts/pacer.cjs
python3 scripts/usage-verdict.py
```

Windows 請把 `python3` 換成 `python`。`--demo` 印出範例狀態列；後兩行讀你最近一次的 Codex session：前者印狀態列，後者印 GO／PACE／STOP 並以 0／1／2 結束（3 = NO-DATA，例如還沒有 Codex session）。

> 🧋 省了你時間的話，[請我喝杯飲料](https://drpwchen.com/support/)。

## 安裝成 plugin

把本目錄放入本機 Codex marketplace 後安裝 plugin。安裝完成請開新對話，執行 `/hooks`，檢查並信任兩個 hook。

Codex 實際執行的是依版本號快取的複本，不是本目錄。之後改任何 plugin 檔案，都要先在 `.codex-plugin/plugin.json` 調升 `version`，再跑一次 `codex plugin add`，改動才會生效；若 `hooks/hooks.json` 有變，還要在 `/hooks` 重新信任。

手動執行：

```bash
node scripts/pacer.cjs
python3 scripts/usage-verdict.py
```

Windows 請把 `python3` 換成 `python`。`pacer.cjs --json` 可輸出機器可讀資料，`--demo` 可預覽顯示。

## 四個部分

- `statusline-mcp.cjs`：畫面最下面那一行。一支小的 stdio MCP server，Codex 向它要內容；同時把用量存下來給 verdict 用。
- `pacer.cjs`：讀取 Codex 最新的 `token_count` 事件，顯示額度、重置時間與 context 使用率。
- `budget-guard.cjs`：掛在 `UserPromptSubmit` 與 `PostToolUse`，85% 開始收斂，93% 要求乾淨收尾。
- `usage-verdict.py`：輸出 GO（0）、PACE（1）、STOP（2）或 NO-DATA（3）。

Codex 不會執行狀態列指令，而是向 MCP server 要一份小小的畫面內容（`tui.status_line_provider`），`statusline-mcp.cjs` 就是這個角色。Codex 方案可能只提供一個 window，時長也不一定是 5h／7d，所以顯示名稱會依事件中的 `window_minutes` 自動產生。

plugin 的 hook 把狀態放在 plugin data 目錄，其他都放 `~/.codex/codex-pacer/`；verdict 讀比較新的那一份。可用 `CODEX_PACER_DIR` 覆寫。

## 限制

- Codex 不會告訴外掛終端機有多寬，所以不能像 claude-pacer 自動換成緊湊版：它會先縮短主題，再換到第二行（第一行結尾會留一個 `│`）。Codex 可能只給兩行；寬度小於約 50 欄時，token 數和模型可能被切掉。視窗一直都這麼窄，就設 `"tier": "compact"`。
- 主題用的是 Codex 自己取的對話名稱，送出第一句話之後才會出現。
- hook、`pacer.cjs` 和 verdict 依賴 Codex 的 transcript JSONL，這不是穩定的公開介面；格式一變就回 NO-DATA，不會亂猜。
- guard 只是把配速提示注入模型 context，無法強制 Codex 停手。
- hook 要在 `/hooks` 信任一次；改動 plugin 檔案後要調升 `version` 並重新安裝才會載入（見上）。

## 相關工具

[claude-pacer](https://github.com/drpwchen/claude-pacer)——原版，給 Claude Code 用。[agy-pacer](https://github.com/drpwchen/agy-pacer)——給 Antigravity CLI 用。

## 授權

MIT；衍生自 Po-Wei Chen 的 claude-pacer。

## Support 支持

覺得這個工具有幫助嗎？歡迎[請我喝飲料](https://drpwchen.com/support/) 🧋
If this tool helped you, you can [buy me a drink](https://drpwchen.com/en/support/).
