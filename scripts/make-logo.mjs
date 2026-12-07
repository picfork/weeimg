// Generates the weeimg logo files from one geometry, so the mark, favicon and wordmark never drift.
//   node scripts/make-logo.mjs  ->  site/public/logo.svg, site/public/favicon.svg
//
// The PNGs (og.png 1200×630, apple-touch-icon.png 180×180) are screenshots of scripts/brand/*.html,
// which use these SVGs; re-render them after changing the logo:
//   chrome --headless=new --hide-scrollbars --force-device-scale-factor=1 --window-size=1200,630 \
//     --screenshot=site/public/og.png file://$PWD/scripts/brand/og.html
//   (same with --window-size=180,180, touch-icon.html -> apple-touch-icon.png)
//
// Construction (units): stroke 5 everywhere. Mark is a 34-unit square: a rounded frame with a solid
// quarter-size square in its corner (a wee image inside the image) and a sun dot. Letters are monoline
// geometric lowercase on a 24-unit x-height, baseline y=24; the i's tittle is a square in the accent colour.
import { writeFileSync } from "node:fs";

const S = 5;
const C = {
  light: { ink: "#131312", ink3: "#6c6a65", accent: "#0f6e56" },
  dark: { ink: "#ecebe8", ink3: "#9c9a94", accent: "#5cc8a5" },
};

const mark = `<rect class="k" x="2.5" y="2.5" width="29" height="29" rx="6.5" fill="none" stroke-width="${S}"/>`
  + `<path class="g" d="M0 17H12.5A4.5 4.5 0 0 1 17 21.5V34H9A9 9 0 0 1 0 25Z"/>`
  + `<circle class="g" cx="23" cy="11" r="3.25"/>`;

const f = n => +n.toFixed(2);
const at = (cx, cy, r, deg) => [f(cx + r * Math.cos(deg * Math.PI / 180)), f(cy + r * Math.sin(deg * Math.PI / 180))];

const glyphs = {
  w: x => [`M${x + 2.5} 2.5L${x + 10} 21.5L${x + 17.5} 2.5L${x + 25} 21.5L${x + 32.5} 2.5`, 35],
  e: x => {
    const [ex, ey] = at(x + 12, 12, 9.5, 58);
    return [`M${x + 2.5} 12H${x + 21.5}A9.5 9.5 0 1 0 ${ex} ${ey}`, 24];
  },
  i: x => [`M${x + 2.5} 2.5V21.5`, 5],
  m: x => [`M${x + 2.5} 21.5V10A7.5 7.5 0 0 1 ${x + 17.5} 10V21.5M${x + 17.5} 10A7.5 7.5 0 0 1 ${x + 32.5} 10V21.5`, 35],
  g: x => {
    const [hx, hy] = at(x + 13.5, 24, 8, 150);
    return [`M${x + 21.5} 12A9.5 9.5 0 1 1 ${x + 21.5} 11.99M${x + 21.5} 2.5V24A8 8 0 0 1 ${hx} ${hy}`, 24];
  },
};
const GAP = { we: 1.5, ee: 3.5, ei: 4, im: 4.5, mg: 3.5 };

const MARK_GAP = 10;
let x = 34 + MARK_GAP, prev = "", wee = "", img = "", tittle = "";
for (const [n, ch] of [..."weeimg"].entries()) {
  if (prev) x += GAP[prev + ch];
  const [d, w] = glyphs[ch](x);
  if (n < 3) wee += d; else img += d;
  if (ch === "i") tittle = `<rect class="g" x="${x}" y="-10" width="5" height="5"/>`;
  x += w; prev = ch;
}

const style = (rules) => `<style>${rules(C.light)}@media (prefers-color-scheme:dark){${rules(C.dark)}}</style>`;

const W = f(x + 2), H = 47;
const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -11 ${W} ${H}">`
  + style(c => `.k,.a{stroke:${c.ink}}.b{stroke:${c.ink3}}.g{fill:${c.accent}}`)
  + `<g transform="translate(0 -10)">${mark}</g>`
  + `<g fill="none" stroke-width="${S}" stroke-linecap="round" stroke-linejoin="round">`
  + `<path class="a" d="${wee}"/><path class="b" d="${img}"/></g>${tittle}</svg>\n`;

const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 36 36">`
  + style(c => `.k{stroke:${c.ink}}.g{fill:${c.accent}}`) + mark + `</svg>\n`;

writeFileSync(new URL("../site/public/logo.svg", import.meta.url), logo);
writeFileSync(new URL("../site/public/favicon.svg", import.meta.url), favicon);
console.log(`logo.svg ${W}x${H} (aspect ${f(W / H)}), favicon.svg`);
