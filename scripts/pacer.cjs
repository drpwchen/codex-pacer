#!/usr/bin/env node
'use strict';
// Standalone status command. The live footer is statusline-mcp.cjs; both draw
// with render.cjs.
const fs = require('fs');
const path = require('path');
const { CODEX_HOME, DIR, LIMITS_FILE, readJson, latestTurnContext, threadName, snapshotFromTranscript, persist } = require('./pacer-lib.cjs');
const { toAnsi } = require('./render.cjs');

const argv = process.argv.slice(2);
const value = f => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null; };

function findLatestTranscript() {
  const found = [];
  (function walk(dir) {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.jsonl')) try { found.push({ p, t: fs.statSync(p).mtimeMs }); } catch {}
    }
  })(path.join(CODEX_HOME, 'sessions'));
  found.sort((a, b) => b.t - a.t);
  return found[0] && found[0].p;
}

const draw = (s, cfg) => toAnsi({ topic: s.topic, windows: [s.primary, s.secondary], context: s.context, model: s.model, effort: s.effort }, cfg, Date.now());

function demo(cfg) {
  const now = Date.now() / 1000;
  const s = {
    topic: 'Refactor auth middleware', model: 'GPT-6.2-Sol', effort: 'high',
    primary: { label: '5h', used_percentage: 42, resets_at: now + 2.9 * 3600, window_minutes: 300 },
    secondary: { label: '7d', used_percentage: 71, resets_at: now + 3.2 * 86400, window_minutes: 10080 },
    context: { used_tokens: 147200, used_percentage: 31 },
  };
  for (const tier of ['full', 'compact', 'minimal']) console.log(draw(s, Object.assign({}, cfg, { tier })));
}

function main() {
  const cfg = readJson(path.join(DIR, 'config.json'), {}) || {};
  if (argv.includes('--demo')) return demo(cfg);
  const transcript = value('--transcript') || findLatestTranscript();
  const turn = transcript ? latestTurnContext(transcript) : {};
  let s = snapshotFromTranscript(transcript, value('--model') || turn.model);
  if (s) { persist(s); s = Object.assign({}, s, { effort: turn.effort || null, topic: threadName(transcript) }); }
  else s = readJson(LIMITS_FILE);
  if (!s) { console.error('NO-DATA: no Codex token_count event found.'); process.exitCode = 3; return; }
  console.log(argv.includes('--json') ? JSON.stringify(s) : draw(s, cfg));
}
try { main(); } catch {}
