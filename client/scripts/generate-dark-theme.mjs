// Generates client/src/dark-theme.css: a `.dark`-scoped override for every
// hardcoded arbitrary color utility used in the app. Re-run when new colors
// appear: npm run theme:dark
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(process.cwd(), 'src');
const OUT = path.join(SRC, 'dark-theme.css');

// --- color helpers -----------------------------------------------------------
const chan = (hexRaw) => {
  const hex = hexRaw.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
};
const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (hex) => {
  const [r, g, b] = chan(hex).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const hsl = (hex) => {
  const [r, g, b] = chan(hex);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const s = max === 0 ? 0 : d / max;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return [h, s];
};
const isBlue = (hex) => { const [h, s] = hsl(hex); return h >= 190 && h <= 260 && s >= 0.5 && lum(hex) >= 0.1; };
const isGreen = (hex) => { const [h, s] = hsl(hex); return h > 90 && h < 170 && s >= 0.5 && lum(hex) >= 0.1; };

// --- mappings ----------------------------------------------------------------
const GREEN_TINTS = new Set(['#E1F6E6', '#DDF6E5', '#D5F0DD', '#D7EFDD']);
const PAGE_BG = '#F4F7FC';

const mapText = (hex) => {
  if (isBlue(hex)) return '#5FA8FF';
  if (isGreen(hex)) return '#55C97F';
  const l = lum(hex);
  if (l <= 0.075) return '#E7EEF8';
  if (l <= 0.22) return '#C2CFE3';
  return '#8FA4BE';
};
const mapSurface = (hex) => {
  if (GREEN_TINTS.has(hex.toUpperCase())) return '#123324';
  if (isBlue(hex) || isGreen(hex)) return null;
  if (hex.toUpperCase() === PAGE_BG) return '#0B1524';
  const l = lum(hex);
  if (l >= 0.93) return '#11213A';
  if (l >= 0.80) return '#16284A';
  if (l >= 0.62) return '#1B3258';
  if (l >= 0.45) return '#213C63';
  return null;
};
const mapBorder = (hex) =>
  isBlue(hex) || isGreen(hex) ? null : lum(hex) >= 0.5 ? '#24334F' : null;

const PROPS = {
  text: { prop: 'color', map: mapText },
  fill: { prop: 'color', map: mapText },
  stroke: { prop: 'color', map: mapText },
  bg: { prop: 'background-color', map: mapSurface },
  from: { prop: '--tw-gradient-from', map: mapSurface },
  via: { prop: '--tw-gradient-via', map: mapSurface },
  to: { prop: '--tw-gradient-to', map: mapSurface },
  border: { prop: 'border-color', map: mapBorder },
  ring: { prop: '--tw-ring-color', map: () => '#2F6FC9' },
};

// --- token extraction --------------------------------------------------------
const TOKEN_RE =
  /((?:[a-zA-Z0-9]+:)*)(bg|text|border|from|via|to|ring|fill|stroke)-\[(#[0-9A-Fa-f]{3,8})\](?:\/(\d{1,3}))?/g;
const WHITE_RE = /((?:[a-zA-Z0-9]+:)*)(bg|text|border)-white(?:\/(\d{1,3}))?/g;
const SHADOW_RE = /((?:[a-zA-Z0-9]+:)*shadow-\[[^\]]*rgba\([^\]]*\)[^\]]*\])/g;

const esc = (s) => s.replace(/([.:[\]#/])/g, '\\$1');
const colorVal = (hex, pct) =>
  pct == null ? hex.toLowerCase() : `color-mix(in oklab, ${hex.toLowerCase()} ${pct}%, transparent)`;

const rules = new Map();
const addRule = (selector, prop, value) => {
  const key = `${selector}|${prop}`;
  if (!rules.has(key)) rules.set(key, { selector, prop, value });
};

for (const file of globSync(`${SRC}/**/*.{jsx,js,css}`, { nodir: true })) {
  const text = readFileSync(file, 'utf8');

  for (const [, variants, category, hex, pct] of text.matchAll(TOKEN_RE)) {
    const { prop, map } = PROPS[category];
    const dark = map(hex);
    if (!dark) continue;
    const base = `${category}-[${hex}]${pct ? `/${pct}` : ''}`;
    const v = variants.split(':').filter(Boolean);
    const pseudo = v.includes('hover') ? ':hover' : v.includes('placeholder') ? '::placeholder' : '';
    addRule(`.dark .${esc(base)}${pseudo}`, prop, colorVal(dark, pct));
  }

  for (const [, variants, category, pct] of text.matchAll(WHITE_RE)) {
    const { prop } = PROPS[category];
    const dark = category === 'bg' ? '#101C31' : category === 'border' ? '#24334F' : '#EFF4FB';
    const base = `${category}-white${pct ? `/${pct}` : ''}`;
    const v = variants.split(':').filter(Boolean);
    const pseudo = v.includes('hover') ? ':hover' : '';
    addRule(`.dark .${esc(base)}${pseudo}`, prop, dark);
  }

  for (const [, token] of text.matchAll(SHADOW_RE)) {
    const className = token.replace(/^/, '');
    let base = className;
    let selectorSuffix = '';
    if (base.endsWith(':hover') === false && base.includes(':hover')) {
      selectorSuffix = ':hover';
      base = base.replace(':hover', '');
    }
    const body = base.replace(/^[^[]*\[/, '').replace(/\]$/, '').replace(/_/g, ' ');
    const darkShadow = body.replace(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*[\d.]+\s*\)/, 'rgba(0, 0, 0, 0.55)');
    addRule(`.dark .${esc(base)}${selectorSuffix}`, 'box-shadow', darkShadow);
  }
}

// --- emit --------------------------------------------------------------------
const out = [
  '/* GENERATED by scripts/generate-dark-theme.mjs - do not edit by hand.',
  '   Re-run: npm run theme:dark */',
  '',
  'html.dark {',
  '  color-scheme: dark;',
  '  background-color: #0B1524;',
  '}',
  'html.dark body {',
  '  background-color: #0B1524;',
  '  color: #E7EEF8;',
  '}',
  '',
];

for (const { selector, prop, value } of rules.values()) {
  out.push(`${selector} { ${prop}: ${value}; }`);
}

writeFileSync(OUT, out.join('\n').replace(/\n$/, '\n'));
console.log(`dark-theme.css: ${rules.size} overrides`);
