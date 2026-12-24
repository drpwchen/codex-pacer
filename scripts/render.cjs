'use strict';
// One layout, two outputs: ANSI text (pacer.cjs) and a Codex UI tree
// (statusline-mcp.cjs). Segments, order, bars and colors follow claude-pacer:
//   topic | 5h | 7d | Ctx | model·effort
// A span is [text, style]; style is a space-separated list of
// bold / dim / green / yellow / red / cyan.

const DEFAULTS = {
  display: 'bar',             // 'bar' | 'number'
  topic: true,
  context: true,
  context_display: 'tokens',  // 'tokens' | 'pct'
  context_yellow: 200000,
  context_red: 400000,
  labels: 'en',               // 'en' | 'zh' (number mode only)
  model: true,
  topic_chars: 20,
  bar_width: 6,
  tier: 'auto',               // 'auto' = full | 'compact' | 'minimal'
};
const TIERS = { auto: 0, full: 0, compact: 1, minimal: 2 };
const EFFORT_ABBR = { minimal: 'min', low: 'lo', medium: 'med', high: 'hi', xhigh: 'xhi', max: 'max' };

function mergeConfig(user) {
  const cfg = Object.assign({}, DEFAULTS);
  if (!user || typeof user !== 'object') return cfg;
  for (const k of Object.keys(DEFAULTS)) {
    if (user[k] === undefined) continue;
    // null is meaningful only for the two color thresholds ("no threshold").
    if (typeof user[k] === typeof DEFAULTS[k] || (user[k] === null && /^context_(yellow|red)$/.test(k))) cfg[k] = user[k];
  }
  if (!(cfg.bar_width >= 1 && cfg.bar_width <= 40)) cfg.bar_width = DEFAULTS.bar_width;
  cfg.bar_width = Math.round(cfg.bar_width);
  return cfg;
}

const pctStyle = p => (p >= 90 ? 'red bold' : p >= 70 ? 'yellow' : 'green');

function fmtDur(ms) {
  if (!(ms > 0)) return '0m';
  const m = Math.floor(ms / 60000);
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `${d}d${h}h`;
  if (h > 0) return `${h}h${String(mm).padStart(2, '0')}m`;
  return `${mm}m`;
}

function fmtTokens(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e4) return `${Math.round(n / 1e3)}k`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}

function truncate(text, max) {
  let t = String(text).replace(/\s+/g, ' ').trim();
  if (/[\u3000-\u9fff\uac00-\ud7a3\uf900-\ufaff]/.test(t)) t = t.replace(/ /g, '');
  const chars = Array.from(t);
  return chars.slice(0, max).join('') + (chars.length > max ? '…' : '');
}

// The elapsed-time marker ┃ is inserted BETWEEN cells, never over a cell.
function bar(pct, timePct, w) {
  const cell = p => Math.max(0, Math.min(w, Math.round(p / 100 * w)));
  const filled = cell(pct);
  const marker = typeof timePct === 'number' ? cell(timePct) : -1;
  const out = [];
  const push = (ch, style) => {
    const last = out[out.length - 1];
    if (last && last[1] === style) last[0] += ch; else out.push([ch, style]);
  };
  for (let i = 0; i <= w; i++) {
    if (i === marker) push('┃', '');
    if (i < w) { if (i < filled) push('▓', pctStyle(pct)); else push('░', 'dim'); }
  }
  return out;
}

function windowSpans(label, win, now, level, cfg) {
  const sp = level > 0 ? '' : ' ';
  if (!win || typeof win.used_percentage !== 'number') return [[`${label}${sp}–`, 'dim']];
  const pct = Math.round(win.used_percentage);
  const c = pctStyle(pct);
  const known = Number.isFinite(win.resets_at) && win.resets_at > 0;
  const remain = known ? win.resets_at * 1000 - now : null;
  const windowMs = (win.window_minutes || 0) * 60000;
  const timePct = known && windowMs > 0
    ? Math.max(0, Math.min(100, Math.round(100 * (1 - remain / windowMs)))) : null;
  const head = [label, 'bold'];
  const left = pre => (known ? [[pre + fmtDur(remain), 'dim']] : []);
  if (level >= 2) return [head, [`${pct}%`, c]];
  if (cfg.display !== 'number') {
    if (level === 1) return [head, ...bar(pct, null, 4), ...left('')];
    return [head, [' ', ''], ...bar(pct, timePct, cfg.bar_width), [' ', ''], [`${pct}%`, c], ...left('·')];
  }
  if (level === 1) return [head, [`${pct}%`, c], ...left('·')];
  const zh = cfg.labels === 'zh';
  const tail = known ? `·${zh ? `剩${fmtDur(remain)}` : `${fmtDur(remain)} left`}${timePct === null ? '' : `·${zh ? '時' : 't'}${timePct}%`}` : '';
  return [head, [' ', ''], [`${pct}%`, c], ...(tail ? [[tail, 'dim']] : [])];
}

function contextSpans(ctx, level, cfg) {
  const label = level >= 2 ? 'C' : 'Ctx';
  const tokens = ctx && Number.isFinite(ctx.used_tokens) ? ctx.used_tokens : null;
  const pct = ctx && Number.isFinite(ctx.used_percentage) ? Math.round(ctx.used_percentage) : null;
  const sep = level === 0 ? [[' ', '']] : [];
  if (cfg.context_display !== 'pct' && tokens !== null) {
    const y = cfg.context_yellow, r = cfg.context_red;
    let c;
    if (typeof y === 'number' || typeof r === 'number')
      c = typeof r === 'number' && tokens >= r ? 'red bold' : typeof y === 'number' && tokens >= y ? 'yellow' : 'green';
    else c = pct !== null ? pctStyle(pct) : 'green';
    return [[label, 'bold'], ...sep, [fmtTokens(tokens), c]];
  }
  if (pct === null) return [[`${label}–`, 'dim']];
  if (cfg.display !== 'number' && level === 0) return [[label, 'bold'], [' ', ''], ...bar(pct, null, cfg.bar_width), [' ', ''], [`${pct}%`, pctStyle(pct)]];
  return [[label, 'bold'], ...sep, [`${pct}%`, pctStyle(pct)]];
}

function modelSpans(name, effort, level) {
  if (!name) return null;
  let n = name;
  if (level >= 2) n = name.split(/[\s-]+/).filter(Boolean).map(w => (/^[\d.]/.test(w) ? w : w[0])).join('');
  else if (level === 1) n = name.replace(/ /g, '');
  const e = effort ? '·' + (level > 0 ? EFFORT_ABBR[effort] || effort : effort) : '';
  return [[n + e, 'dim']];
}

// view: { topic, windows: [normalized window], context, model, effort }
// → [{ key, spans }] in display order.
function segments(view, userCfg, now) {
  const cfg = mergeConfig(userCfg);
  const level = TIERS[cfg.tier] || 0;
  const out = [];
  if (cfg.topic && view.topic) out.push({ key: 'topic', spans: [[truncate(view.topic, level > 0 ? 10 : cfg.topic_chars), 'cyan']] });
  const wins = (view.windows || []).filter(Boolean).slice().sort((a, b) => (a.window_minutes || 0) - (b.window_minutes || 0));
  // No data at all yet: placeholders, like claude-pacer's first render. Once
  // there is data, a window the plan does not have is simply not shown.
  if (!wins.length) for (const l of ['5h', '7d']) out.push({ key: l, spans: windowSpans(l, null, now, level, cfg) });
  for (const w of wins) out.push({ key: w.label, spans: windowSpans(w.label, w, now, level, cfg) });
  if (cfg.context) out.push({ key: 'ctx', spans: contextSpans(view.context, level, cfg) });
  const m = cfg.model ? modelSpans(view.model, view.effort, level) : null;
  if (m) out.push({ key: 'model', spans: m });
  return { level, segs: out };
}

const ANSI = { bold: '\x1b[1m', dim: '\x1b[2m', green: '\x1b[32m', yellow: '\x1b[33m', red: '\x1b[31m', cyan: '\x1b[36m' };
function toAnsi(view, cfg, now) {
  const { level, segs } = segments(view, cfg, now);
  const paint = ([t, s]) => (s ? s.split(' ').map(k => ANSI[k]).join('') + t + '\x1b[0m' : t);
  const sep = level > 0 ? paint(['│', 'dim']) : ` ${paint(['│', 'dim'])} `;
  return segs.map(x => x.spans.map(paint).join('')).join(sep);
}

// Codex has no "dim" text; status-metadata is the theme's comment color.
function spanNode([text, style]) {
  const keys = style ? style.split(' ') : [];
  const color = keys.includes('dim') ? 'status-metadata' : keys.find(k => k !== 'bold');
  const props = {};
  if (color) props.color = color;
  if (keys.includes('bold')) props.weight = 'bold';
  return Object.keys(props).length ? { type: 'text', props, children: [text] } : text;
}

// Codex does not tell providers how wide the terminal is, so the tree wraps by
// itself. The footer is often limited to two rows, so:
// - topic + first window share one nested row in which only the topic can
//   shrink (one line, "…"), the way claude-pacer shortens the topic first;
// - Ctx and model form one item and move to the second row together;
// - spaces are non-breaking, so a segment is never split across rows.
const solid = spans => ({ type: 'text', props: { preserveWhitespace: true }, children: spans.map(([t, s]) => spanNode([t.replace(/ /g, '\u00a0'), s])) });

function toTree(view, cfg, now) {
  const { level, segs } = segments(view, cfg, now);
  const gap = level > 0 ? 0 : 1;
  const sep = [level > 0 ? '│' : ' │', 'dim'];
  const joined = [level > 0 ? '│' : ' │ ', 'dim'];
  const topic = segs.length > 1 && segs[0].key === 'topic' ? segs.shift() : null;
  const items = [];
  for (const s of segs) {
    if (s.key === 'model' && items.length && items[items.length - 1].key === 'ctx') items[items.length - 1].spans.push(joined, ...s.spans);
    else items.push({ key: s.key, spans: s.spans.slice() });
  }
  if (!items.length) return null;
  items.forEach((it, i) => { if (i < items.length - 1) it.spans.push(sep); });
  const children = items.map(it => solid(it.spans));
  if (topic) {
    const [text, style] = topic.spans[0];
    children[0] = {
      type: 'row', props: { gap },
      children: [{ type: 'text', props: { color: style, maxLines: 1 }, children: [text] }, solid([['│', 'dim']]), children[0]],
    };
  }
  return { type: 'row', props: { gap, rowGap: 0, wrap: 'wrap' }, children };
}

module.exports = { DEFAULTS, mergeConfig, segments, toAnsi, toTree, truncate, fmtDur, fmtTokens };
