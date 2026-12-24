// Renderer + MCP provider tests. Every child process gets a throwaway
// CODEX_PACER_DIR / CODEX_HOME. Run: node tests/test_statusline.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { toAnsi, toTree } = require('../scripts/render.cjs');

const ROOT = path.join(__dirname, '..');
const NOW = 1798000000; // pinned clock, epoch seconds
let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`); }
}
const plain = s => s.replace(/\x1b\[[0-9;]*m/g, '');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pacer-test-'));
const treeText = n => (typeof n === 'string' ? n : (n.children || []).map(treeText).join(''));
// One string per wrap item; the gap of a nested row counts as a space.
const lines = t => t.children.map(c => (c.type === 'row' ? c.children.map(treeText).join(' '.repeat(c.props.gap)) : treeText(c)).replace(/\u00a0/g, ' '));

const win = (label, minutes, pct, left) => ({ label, window_minutes: minutes, used_percentage: pct, resets_at: NOW + left });
const view = {
  topic: '說明 肩關節 夾擠', model: 'GPT-6.2 Sol', effort: 'low',
  windows: [win('5h', 300, 75, 9000), win('7d', 10080, 21, 432000)],
  context: { used_tokens: 31908, used_percentage: 6 },
};
const at = NOW * 1000;

console.log('\n1. layout matches claude-pacer');
check('full', plain(toAnsi(view, {}, at)), '說明肩關節夾擠 │ 5h ▓▓▓┃▓▓░ 75%·2h30m │ 7d ▓░┃░░░░ 21%·5d0h │ Ctx 32k │ GPT-6.2 Sol·low');
check('compact', plain(toAnsi(view, { tier: 'compact' }, at)), '說明肩關節夾擠│5h▓▓▓░2h30m│7d▓░░░5d0h│Ctx32k│GPT-6.2Sol·lo');
check('minimal', plain(toAnsi(view, { tier: 'minimal' }, at)), '說明肩關節夾擠│5h75%│7d21%│C32k│G6.2S·lo');
check('number', plain(toAnsi(view, { display: 'number', topic: false }, at)), '5h 75%·2h30m left·t50% │ 7d 21%·5d0h left·t29% │ Ctx 32k │ GPT-6.2 Sol·low');
check('colors', toAnsi(Object.assign({}, view, { topic: null, model: null, context: { used_tokens: 400000 }, windows: [win('5h', 300, 91, 9000)] }), {}, at).includes('\x1b[31m\x1b[1m400k'), true);

console.log('\n2. fields a plan does not have');
check('weekly only: no 5h', plain(toAnsi(Object.assign({}, view, { windows: [win('7d', 10080, 21, 432000), null] }), {}, at)), '說明肩關節夾擠 │ 7d ▓░┃░░░░ 21%·5d0h │ Ctx 32k │ GPT-6.2 Sol·low');
check('nothing yet', plain(toAnsi({ windows: [null, null], context: {}, model: 'M' }, {}, at)), '5h – │ 7d – │ Ctx– │ M');

console.log('\n3. UI tree');
const tree = toTree(view, {}, at);
check('items: Ctx and model travel together', lines(tree), ['說明肩關節夾擠 │ 5h ▓▓▓┃▓▓░ 75%·2h30m │', '7d ▓░┃░░░░ 21%·5d0h │', 'Ctx 32k │ GPT-6.2 Sol·low']);
check('wraps without blank rows', tree.props, { gap: 1, rowGap: 0, wrap: 'wrap' });
check('only the topic may shrink', [tree.children[0].children[0].props.maxLines, / /.test(treeText(tree.children[0].children[2]) + treeText(tree.children[1]) + treeText(tree.children[2]))], [1, false]);
check('no topic: no nested row', toTree(Object.assign({}, view, { topic: null }), {}, at).children.map(c => c.type), ['text', 'text', 'text']);
check('config garbage falls back', lines(toTree(view, { bar_width: 'x', topic_chars: null, context_red: null }, at)), lines(tree));

console.log('\n4. MCP provider, as Codex 0.180 talks to it');
const state = {
  account: { rate_limits: [{ limit_id: 'codex', limit_name: 'codex',
    primary_limit: { used_percent: 75, window_minutes: 300, resets_at: NOW + 9000 },
    secondary_limit: { used_percent: 21, window_minutes: 10080, resets_at: NOW + 432000 } }] },
  app: { cli_version: '0.180.0', ui_extensions_version: 1, display_mode: 'standard' },
  thread: { id: 'x', name: '說明肩關節夾擠', model: { display_name: 'GPT-6.2 Sol', id: 'gpt-6.2-sol', provider: 'openai', reasoning_level: 'low' },
    usage: { context: { context_window_size: 475000, used_tokens: 31908, used_percentage: 6 } } },
};
const read = s => ({ method: 'resources/read', params: { uri: 'ui://codex-pacer/footer', _meta: { 'com.openai/codex-statusline-state': s } } });
function rpc(dir, reqs) {
  const input = reqs.map((r, i) => JSON.stringify(Object.assign({ jsonrpc: '2.0' }, r.notify ? {} : { id: i }, { method: r.method, params: r.params }))).join('\n') + '\n';
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'statusline-mcp.cjs')], { input, encoding: 'utf8', env: Object.assign({}, process.env, { CODEX_PACER_DIR: dir, USAGE_VERDICT_NOW: String(NOW) }) });
  return r.stdout.trim().split('\n').map(l => JSON.parse(l));
}
{
  const d = tmp();
  const out = rpc(d, [{ method: 'initialize', params: {} }, { method: 'notifications/initialized', notify: true }, { method: 'tools/list' }, read(state), read({}), { method: 'nope' }]);
  check('notification gets no reply', out.length, 5);
  const eps = out[1].result.tools[0]._meta['openai/ui'].entrypoints;
  check('one statusline entrypoint', eps, [{ type: 'statusline', resourceUri: 'ui://codex-pacer/footer' }]);
  check('tool hidden from the model', out[1].result.tools[0]._meta.ui.visibility, ['app']);
  check('no resource offered to the model', rpc(d, [{ method: 'resources/list' }])[0].result.resources, []);
  const c = out[2].result.contents;
  check('one JSON resource', [c.length, c[0].mimeType, c[0].uri], [1, 'application/json', 'ui://codex-pacer/footer']);
  check('footer text', lines(JSON.parse(c[0].text)), lines(tree));
  check('empty snapshot does not fail', lines(JSON.parse(out[3].result.contents[0].text)), ['5h – │', '7d – │', 'Ctx–']);
  check('unknown method', out[4].error.code, -32601);
  const saved = JSON.parse(fs.readFileSync(path.join(d, 'limits.json'), 'utf8'));
  check('limits.json for the verdict', [saved.primary.label, saved.primary.used_percentage, saved.secondary.label, saved.context.used_tokens], ['5h', 75, '7d', 31908]);
}

console.log('\n5. context is what is in the window now, not the running total');
{
  const d = tmp();
  const f = path.join(d, 't.jsonl');
  fs.writeFileSync(f, [
    { type: 'turn_context', payload: { model: 'gpt-6.2-sol', effort: 'low' } },
    { type: 'event_msg', timestamp: new Date().toISOString(), payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 866129, total_tokens: 867404 }, last_token_usage: { input_tokens: 51636, total_tokens: 51717 }, model_context_window: 475000 }, rate_limits: { primary: { used_percent: 5, window_minutes: 300, resets_at: Math.floor(Date.now() / 1000) + 3600 } } } },
  ].map(x => JSON.stringify(x)).join('\n'));
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'pacer.cjs'), '--transcript', f], { encoding: 'utf8', env: Object.assign({}, process.env, { CODEX_PACER_DIR: d, CODEX_HOME: d }) });
  check('Ctx and model', plain(r.stdout).trim().split(' │ ').slice(1), ['Ctx 52k', 'gpt-6.2-sol·low']);
}

console.log('\n6. verdict reads the newest numbers and refuses ancient ones');
{
  const py = process.platform === 'win32' ? 'python' : 'python3';
  const now = Math.floor(Date.now() / 1000);
  const env = home => { const e = Object.assign({}, process.env, { CODEX_HOME: home }); delete e.CODEX_PACER_DIR; delete e.PLUGIN_DATA; return e; };
  const put = (home, sub, ts, pct, reset) => { const p = path.join(home, sub); fs.mkdirSync(p, { recursive: true }); fs.writeFileSync(path.join(p, 'limits.json'), JSON.stringify({ ts: ts * 1000, primary: { label: '5h', used_percentage: pct, resets_at: reset, window_minutes: 300 } })); };
  const run = home => spawnSync(py, [path.join(ROOT, 'scripts', 'usage-verdict.py')], { encoding: 'utf8', env: env(home) });
  const a = tmp();
  put(a, 'codex-pacer', now - 100 * 86400, 1, now - 100 * 86400);
  check('ancient → NO-DATA', run(a).status, 3);
  put(a, path.join('plugins', 'data', 'codex-pacer-personal'), now, 95, now + 7200);
  check('newer plugin data wins → STOP', run(a).status, 2);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
