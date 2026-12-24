#!/usr/bin/env node
'use strict';
// Codex custom status line (Codex CLI with /statusline providers, 0.180+).
// A stdio MCP server: Codex sends the displayed thread's snapshot with every
// resources/read and gets a UI tree back. No network, no login files.
// Side effect: saves the usage windows to limits.json for usage-verdict.py.
const path = require('path');
const readline = require('readline');
const { DIR, readJson, normalizeWindow, persist } = require('./pacer-lib.cjs');
const { toTree } = require('./render.cjs');

const URI = 'ui://codex-pacer/footer';
const STATE_KEY = 'com.openai/codex-statusline-state';
const TOOL = {
  name: 'statusline',
  title: 'codex-pacer',
  description: 'Draws the Codex footer. Nothing to call here.',
  inputSchema: { type: 'object', properties: {} },
  annotations: { readOnlyHint: true },
  // visibility without "model": Codex keeps the tool out of what the AI can see or call.
  _meta: { ui: { visibility: ['app'] }, 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: URI }] } },
};

function clock() {
  const pinned = parseFloat(process.env.USAGE_VERDICT_NOW); // epoch seconds, tests only
  return pinned > 0 ? Math.round(pinned * 1000) : Date.now();
}

function viewFromState(state) {
  const thread = (state && state.thread) || {};
  const limits = (state && state.account && state.account.rate_limits) || [];
  const rl = limits.find(l => l && l.limit_id === 'codex') || limits[0] || {};
  const primary = normalizeWindow(rl.primary_limit, 'primary', true);
  const secondary = normalizeWindow(rl.secondary_limit, 'secondary', true);
  const ctx = (thread.usage && thread.usage.context) || {};
  const model = thread.model || {};
  return {
    topic: thread.name || null,
    windows: [primary, secondary],
    context: { used_tokens: ctx.used_tokens, used_percentage: ctx.used_percentage, size: ctx.context_window_size || null },
    model: model.display_name || model.id || null,
    model_id: model.id || null,
    effort: model.reasoning_level || null,
  };
}

let lastSaved = '';
function save(view, now) {
  const [primary, secondary] = view.windows;
  if (!primary && !secondary) return;
  // Only write when the numbers move: an idle session must not stamp its old
  // reading as newer than another session's.
  const key = JSON.stringify([primary, secondary]);
  if (key === lastSaved) return;
  lastSaved = key;
  const c = view.context;
  persist({
    ts: now, primary: primary || secondary, secondary: primary ? secondary : null,
    context: Number.isFinite(c.used_tokens) ? { used_percentage: c.used_percentage, used_tokens: c.used_tokens, size: c.size } : null,
    model: view.model_id, limit_id: 'codex',
  });
}

function respond(method, params) {
  switch (method) {
    case 'initialize':
      return { protocolVersion: '2025-06-18', capabilities: { tools: {}, resources: {} }, serverInfo: { name: 'codex-pacer', version: '0.2.1' } };
    case 'ping': return {};
    case 'tools/list': return { tools: [TOOL] };
    case 'tools/call': return { content: [{ type: 'text', text: 'codex-pacer draws the Codex footer; there is nothing to call.' }] };
    case 'resources/list': return { resources: [] }; // Codex reads the footer by URI; nothing here for the AI to browse
    case 'resources/templates/list': return { resourceTemplates: [] };
    case 'resources/read': {
      if (params.uri !== URI) throw Object.assign(new Error('Unknown resource URI'), { code: -32602 });
      const now = clock();
      let tree = null;
      try {
        const view = viewFromState((params._meta || {})[STATE_KEY]);
        tree = toTree(view, readJson(path.join(DIR, 'config.json'), {}), now);
        save(view, now);
      } catch {} // a null tree clears the footer; never take the TUI down
      return { contents: [{ uri: URI, mimeType: 'application/json', text: JSON.stringify(tree) }] };
    }
    default: throw Object.assign(new Error('Method not found'), { code: -32601 });
  }
}

function main() {
  readline.createInterface({ input: process.stdin, crlfDelay: Infinity }).on('line', line => {
    if (!line.trim()) return;
    let req; const reply = { jsonrpc: '2.0', id: null };
    try { req = JSON.parse(line); } catch { reply.error = { code: -32700, message: 'Parse error' }; }
    if (req) {
      if (typeof req.method !== 'string') { if (req.id === undefined) return; reply.id = req.id; reply.error = { code: -32600, message: 'Invalid request' }; }
      else if (req.id === undefined) return; // notification
      else {
        reply.id = req.id;
        try { reply.result = respond(req.method, req.params || {}); }
        catch (e) { reply.error = { code: e.code || -32603, message: e.message }; }
      }
    }
    process.stdout.write(JSON.stringify(reply) + '\n');
  });
}

if (require.main === module) main();
module.exports = { viewFromState, respond, URI, STATE_KEY };
