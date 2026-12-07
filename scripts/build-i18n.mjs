// Renders the localized copies of every page from site/templates, and the sitemap.
//
// The English pages are the source. Each locale file in site/i18n/ holds a `strings` map from an
// English fragment — a text node or a whole element's inner HTML — to that fragment in the target
// language, plus a `ui` map with the handful of strings that only exist at runtime. Nothing here
// rewrites the markup: a translation is a substitution on the template, so an untranslated string
// stays English instead of disappearing.
//
// Run it before `vite build` (it writes the pages vite compiles) and again with --sitemap after,
// because the sitemap belongs in dist/ next to the pages it lists.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const SITE = join(ROOT, "site");
const ORIGIN = "https://weeimg.com";
const main = process.argv.includes("--sitemap");

// Pages that exist in every language. The comparison pages stay English: their searches are
// brand-vs-brand queries typed in English, and a translated copy of a facts table goes stale in
// more places. licenses/ is legal text and stays in English for the same kind of reason.
const PAGES = [
  "index.html",
  "png/index.html",
  "jpeg/index.html",
  "webp/index.html",
];
const TEMPLATES = [
  ...PAGES,
  "vs-tinypng/index.html",
  "vs-squoosh/index.html",
  "vs-iloveimg/index.html",
  "licenses/index.html",
];

/** "png/index.html" -> "png/" */
const pageUrl = (file) => file.replace(/index\.html$/, "");
const langRoot = (locale) => (locale.prefix ? `${locale.prefix}/` : "");

async function loadLocales() {
  const registry = JSON.parse(await readFile(join(SITE, "i18n", "index.json"), "utf8"));
  const locales = [];
  for (const entry of registry.locales) {
    let data = { ui: {}, strings: {} };
    try {
      data = JSON.parse(await readFile(join(SITE, "i18n", `${entry.code}.json`), "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      // A language is advertised in the registry before it is written; skip it until it exists.
      if (entry.code !== "en") {
        console.warn(`i18n ${entry.code}: no ${entry.code}.json, skipped`);
        continue;
      }
      throw error;
    }
    if (entry.code === "en" && data.strings) {
      throw new Error("en.json must not carry translations: English is the template");
    }
    locales.push({ ...entry, ui: data.ui ?? {}, strings: data.strings ?? {} });
  }

  // Runtime strings fall back to English one key at a time, so a locale file only lists what differs.
  const en = locales.find((l) => l.code === "en");
  for (const locale of locales) {
    if (locale !== en) locale.ui = { ...en.ui, ...locale.ui };
  }
  return locales;
}

/** Alternates for <head>: every language, plus x-default pointing at English. */
function alternates(locales, file) {
  const url = pageUrl(file);
  const links = locales.map(
    (l) => `<link rel="alternate" hreflang="${l.lang}" href="${ORIGIN}/${langRoot(l)}${url}">`,
  );
  links.push(`<link rel="alternate" hreflang="x-default" href="${ORIGIN}/${url}">`);
  return links.join("\n");
}

/** The switcher is a <details> so it works with no JavaScript and closes on a second click. */
function switcher(locales, self, file) {
  const url = pageUrl(file);
  const items = locales
    .map((l) => {
      const current = l.code === self.code ? ' aria-current="true"' : "";
      return `<li><a href="/${langRoot(l)}${url}" lang="${l.lang}" hreflang="${l.lang}"${current}>${l.label}</a></li>`;
    })
    .join("\n      ");
  return `<details class="lang">
  <summary aria-label="${self.ui.language}">${self.short}</summary>
  <ul>
    ${items}
  </ul>
</details>`;
}

function translate(html, strings, used) {
  // Longest key first: an aria-label or a paragraph that contains a shorter phrase would otherwise
  // be half-replaced before its own key gets a chance.
  for (const key of Object.keys(strings).sort((a, b) => b.length - a.length)) {
    if (!html.includes(key)) continue;
    html = html.split(key).join(strings[key]);
    used.add(key);
  }
  return html;
}

function finish(html, locale, locales, file) {
  html = html.replace(/<html lang="en">/, `<html lang="${locale.lang}">`);

  // Only the canonical moves with the locale; og:image and the rest stay on the apex domain.
  if (locale.prefix) {
    html = html.replace(
      /(<link rel="canonical" href="https:\/\/weeimg\.com\/)/,
      `$1${locale.prefix}/`,
    );
  }

  html = html.replace("<!--i18n-->", alternates(locales, file));
  html = html.replace("  <!--lang-->", "  " + switcher(locales, locale, file).replace(/\n/g, "\n  "));

  // The runtime strings main.js needs, English first so a missing key falls back rather than blank.
  if (html.includes('<script type="module" src="/src/main.js"></script>')) {
    const payload = JSON.stringify(locale.ui).replace(/<\//g, "<\\/");
    html = html.replace(
      '<script type="module" src="/src/main.js"></script>',
      `<script type="application/json" id="i18n">${payload}</script>\n<script type="module" src="/src/main.js"></script>`,
    );
  }
  return html;
}

function sitemap(locales) {
  const urls = [];
  const emit = (loc, alternates) => {
    const body = alternates ? `${alternates}\n` : "";
    urls.push(`  <url>\n    <loc>${loc}</loc>\n${body}  </url>`);
  };

  for (const file of PAGES) {
    const url = pageUrl(file);
    const alternates =
      locales
        .map(
          (l) =>
            `    <xhtml:link rel="alternate" hreflang="${l.lang}" href="${ORIGIN}/${langRoot(l)}${url}"/>`,
        )
        .join("\n") +
      `\n    <xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN}/${url}"/>`;
    for (const l of locales) emit(`${ORIGIN}/${langRoot(l)}${url}`, alternates);
  }

  // English-only pages: the comparison pages, and licences (noindex, left out on purpose).
  for (const file of TEMPLATES) {
    if (PAGES.includes(file) || file === "licenses/index.html") continue;
    emit(`${ORIGIN}/${pageUrl(file)}`, "");
  }

  return (
    `<?xml version="1.0" encoding="utf-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n` +
    `${urls.join("\n")}\n</urlset>\n`
  );
}

const locales = await loadLocales();

if (main) {
  const xml = sitemap(locales);
  await writeFile(join(SITE, "dist", "sitemap.xml"), xml);
  console.log(`sitemap: ${xml.match(/<loc>/g).length} urls, ${locales.length} languages`);
  process.exit(0);
}

const templates = new Map();
for (const file of TEMPLATES) {
  templates.set(file, await readFile(join(SITE, "templates", file), "utf8"));
}

// vite only compiles the entries it is told about, so every page in every language is listed here.
const entries = {};
const coverage = [];

for (const locale of locales) {
  // One set for the whole language: a string used on any page counts as applied.
  const used = new Set();
  for (const file of TEMPLATES) {
    // Only the translatable pages get a copy per language; the rest are rendered for English alone.
    if (locale.prefix && !PAGES.includes(file)) continue;
    let html = templates.get(file);
    if (locale.strings) html = translate(html, locale.strings, used);
    html = finish(html, locale, locales, file);
    const out = join(SITE, langRoot(locale), file);
    await mkdir(join(out, ".."), { recursive: true });
    await writeFile(out, html);
    // English is compiled from the paths already in vite.config.js, so it needs no entry here.
    if (locale.prefix) {
      const name = `i18n-${locale.code}-${file.replace(/[\/.]/g, "-").replace(/-html$/, "")}`;
      entries[name] = out;
    }
  }
  const total = Object.keys(locale.strings).length;
  if (total) coverage.push({ locale: locale.code, used: used.size, total });
}

for (const { locale, used, total } of coverage) {
  const stale = total - used;
  const note = stale ? `, ${stale} unused` : "";
  console.log(`i18n ${locale}: ${used}/${total} strings applied${note}`);
}

await writeFile(join(SITE, ".i18n-entries.json"), JSON.stringify(entries, null, 2) + "\n");
console.log(`pages: ${Object.keys(entries).length} (${locales.length} languages)`);
