// Crea un archivo HTML por cada página web publicada (dist/<direccion>.html) con su
// título, descripción e imagen. Así:
//   * Al compartir el enlace en WhatsApp o Facebook se ve el nombre y la foto del negocio.
//   * El servidor responde "200" (no "404") y Google puede indexar la página.
// La página sigue cargando su contenido en vivo desde Supabase: este archivo solo
// aporta la vista previa. También genera sitemap.xml, robots.txt y sites-index.json.
//
// Uso: node scripts/prerender-sites.mjs            (después de "vite build")
//      node scripts/prerender-sites.mjs --hash     (solo imprime la huella del índice)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";

const ORIGIN = (process.env.SITE_ORIGIN || "https://eventos360oficial.com").replace(/\/$/, "");
function env(name) {
  if (process.env[name]) return process.env[name];
  if (existsSync(".env")) {
    const m = readFileSync(".env", "utf8").match(new RegExp(`^${name}=(.*)$`, "m"));
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  }
  return "";
}
const SUPABASE_URL = env("VITE_SUPABASE_URL");
const KEY = env("VITE_SUPABASE_PUBLISHABLE_KEY");

async function fetchIndex() {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/public_sites_index`, {
    method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" }, body: "{}",
  });
  if (!res.ok) throw new Error(`public_sites_index: ${res.status} ${await res.text()}`);
  return (await res.json()).filter((s) => /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(s.slug));
}
const hashOf = (list) => createHash("sha256").update(JSON.stringify(list)).digest("hex").slice(0, 16);

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function withMeta(html, { title, description, image, url }) {
  const set = (re, tag) => (re.test(html) ? (html = html.replace(re, tag)) : (html = html.replace("</head>", `    ${tag}\n  </head>`)));
  set(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
  set(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(description)}" />`);
  set(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${esc(title)}" />`);
  set(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${esc(description)}" />`);
  set(/<meta property="og:image"[^>]*>/, `<meta property="og:image" content="${esc(image)}" />`);
  set(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${esc(url)}" />`);
  set(/<meta property="og:type"[^>]*>/, `<meta property="og:type" content="website" />`);
  set(/<meta name="twitter:card"[^>]*>/, `<meta name="twitter:card" content="summary_large_image" />`);
  set(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${esc(url)}" />`);
  return html;
}

const list = await fetchIndex().catch((e) => { console.warn("⚠ No se pudo leer el índice de páginas:", e.message); return null; });
if (process.argv.includes("--hash")) { console.log(list ? hashOf(list) : "error"); process.exit(0); }

const base = readFileSync("dist/index.html", "utf8");
// La portada de Eventos360: imagen de vista previa con dirección completa
const home = withMeta(base, {
  title: base.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "Eventos360",
  description: base.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "",
  image: `${ORIGIN}/brand/logo.webp`, url: `${ORIGIN}/`,
});
writeFileSync("dist/index.html", home);

if (!list) process.exit(0);   // sin índice: el sitio funciona igual (las páginas cargan por la ruta de respaldo)
for (const s of list) {
  const image = s.image_path && s.image_bucket ? `${SUPABASE_URL}/storage/v1/object/public/${s.image_bucket}/${s.image_path.split("/").map(encodeURIComponent).join("/")}` : `${ORIGIN}/brand/logo.webp`;
  writeFileSync(`dist/${s.slug}.html`, withMeta(base, { title: s.title, description: s.description, image, url: `${ORIGIN}/${s.slug}` }));
}
const today = new Date().toISOString().slice(0, 10);
writeFileSync("dist/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${ORIGIN}/</loc><lastmod>${today}</lastmod></url>
${list.map((s) => `  <url><loc>${ORIGIN}/${s.slug}</loc><lastmod>${String(s.updated_at).slice(0, 10)}</lastmod></url>`).join("\n")}
</urlset>
`);
if (!existsSync("dist/robots.txt")) writeFileSync("dist/robots.txt", `User-agent: *\nAllow: /\nSitemap: ${ORIGIN}/sitemap.xml\n`);
writeFileSync("dist/sites-index.json", JSON.stringify({ hash: hashOf(list), count: list.length }));
console.log(`✓ ${list.length} páginas con vista previa · huella ${hashOf(list)}`);
