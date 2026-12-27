// Run: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const vars = (css) => Object.fromEntries([...css.matchAll(/(--ext-[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
const [lightCss, darkCss] = read('tokens.css').split('[data-theme="dark"],');
const light = vars(lightCss);
const themes = { light, dark: { ...light, ...vars(darkCss) } };

const hex = (t, name) => { const v = t[`--ext-${name}`]; const ref = v.match(/var\(--ext-([\w-]+)\)/); return ref ? hex(t, ref[1]) : v; };
const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

for (const [name, t] of Object.entries(themes)) {
  test(`${name} theme is readable (WCAG AA)`, () => {
    const pairs = [['on-primary', 'primary', 4.5], ['on-primary', 'primary-hover', 4.5]];
    for (const bg of ['bg', 'bg-subtle', 'surface', 'selected']) {
      for (const fg of ['text', 'text-muted', 'accent', 'positive', 'negative']) pairs.push([fg, bg, 4.5]);
      pairs.push(['focus', bg, 3]);
    }
    for (const bg of ['bg', 'surface']) pairs.push(['control-border', bg, 3]);
    for (const [fg, bg, min] of pairs) {
      const c = contrast(hex(t, fg), hex(t, bg));
      assert.ok(c >= min, `${fg} on ${bg}: ${c.toFixed(2)} < ${min}`);
    }
  });
}

for (const file of ['components.css', '../popup/popup.css', '../youtube/overlay.css']) {
  test(`${file} uses defined tokens and no raw colors`, () => {
    const css = read(file);
    assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    for (const [, v] of css.matchAll(/var\((--ext-[\w-]+)/g)) assert.ok(v in light, `${v} is not defined`);
  });
}
