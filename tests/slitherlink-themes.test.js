'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HTML_PATH = path.join(__dirname, '..', 'Slitherlink.html');
const TOKENS = ['bg','panel','text','muted','grid','dot','line','cross','accent','onAccent','accentSoft','error','errorSoft','hint','focus','border'];

function harness() {
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  const match = html.match(/<script id="core">([\s\S]*?)<\/script>/);
  assert.ok(match, 'inline core script exists');
  const context = {};
  vm.createContext(context);
  vm.runInContext(match[1], context, { filename: 'Slitherlink.core.js' });
  return { C: context.SlitherlinkCore, html };
}

function rgb(hex) {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16));
}

function luminance(hex) {
  const channels = rgb(hex).map((value) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

test('exactly seven themes with three dark variants', () => {
  const { C } = harness();
  assert.deepEqual(Object.keys(C.THEMES), ['hell','violett','ozean','wald','dunkel','abendrot','mitternacht']);
  assert.deepEqual(Object.keys(C.THEMES).filter((key) => C.THEMES[key].dark), ['dunkel','abendrot','mitternacht']);
  for (const [key, theme] of Object.entries(C.THEMES)) {
    assert.ok(theme.label, `${key} has a label`);
    assert.equal(typeof theme.dark, 'boolean');
    for (const token of TOKENS) assert.match(theme.colors[token], /^#[0-9a-f]{6}$/i, `${key}.${token}`);
  }
});

test('all theme text pairs meet 4.5 to 1', () => {
  const { C } = harness();
  const pairs = [['text','panel'],['muted','panel'],['muted','bg'],['onAccent','accent'],['error','errorSoft'],['text','accentSoft']];
  for (const [name, theme] of Object.entries(C.THEMES)) {
    for (const [foreground, background] of pairs) {
      const ratio = contrast(theme.colors[foreground], theme.colors[background]);
      assert.ok(ratio >= 4.5, `${name} ${foreground}/${background}: ${ratio.toFixed(2)} < 4.5`);
    }
  }
});

test('all theme UI pairs meet their measured thresholds', () => {
  const { C } = harness();
  for (const [name, theme] of Object.entries(C.THEMES)) {
    for (const token of ['grid','dot','line','cross','accent','error','hint','focus','border']) {
      const ratio = contrast(theme.colors[token], theme.colors.panel);
      assert.ok(ratio >= 3, `${name} ${token}/panel: ${ratio.toFixed(2)} < 3`);
    }
    const soft = contrast(theme.colors.accentSoft, theme.colors.panel);
    assert.ok(soft >= 1.5, `${name} accentSoft/panel: ${soft.toFixed(2)} < 1.5`);
  }
});

test('HTML shell is local, semantic, and contains every required control', () => {
  const { html } = harness();
  assert.match(html, /<html lang="de">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">/);
  assert.match(html, /<title>Slitherlink<\/title>/);
  assert.match(html, /<main/);
  assert.match(html, /<h1[^>]*>Slitherlink<\/h1>/);
  assert.doesNotMatch(html, /<script[^>]+src=/);
  assert.doesNotMatch(html, /<link[^>]+rel="stylesheet"/);
  assert.match(html, /rel="manifest" href="\.\/manifest\.webmanifest"/);
  for (const id of ['board','tool-line','tool-cross','undo','hint','rules','size','theme','new-game','timer','hints-used','overlay','live']) {
    assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
  }
  assert.match(html, /id="overlay"[^>]*role="dialog"[^>]*aria-modal="true"/);
  assert.match(html, /id="live"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /:focus-visible/);
  assert.match(html, /prefers-reduced-motion:\s*no-preference/);
  assert.match(html, /slitherlink\.theme/);
  assert.match(html, /function applyTheme/);
});
