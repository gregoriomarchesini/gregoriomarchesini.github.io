/**
 * Last step of `npm run build`: writes one ready-made HTML file per page.
 *
 * Without this the site is an empty shell until the JavaScript has downloaded
 * and run, and GitHub Pages answers every URL except `/` with a 404. With it,
 * each page arrives as finished HTML (text and images start loading at once)
 * and React then takes over for instant in-site navigation.
 *
 * `/publications` is written to `dist/publications.html`, which GitHub Pages
 * serves at `/publications` directly, without a redirect.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Use React's production build for rendering.
process.env.NODE_ENV = "production";

const dist = path.resolve("dist");
const { render, routes } = await import(pathToFileURL(path.resolve("dist-ssr/entry-server.js")).href);

const shell = fs.readFileSync(path.join(dist, "index.html"), "utf8");
const ROOT = '<div id="root"></div>';
if (!shell.includes(ROOT)) throw new Error(`prerender: ${ROOT} not found in dist/index.html`);

// Unknown URLs get the empty shell: the app boots and shows its own 404 page.
fs.writeFileSync(path.join(dist, "404.html"), shell);

for (const route of routes) {
  const file = path.join(dist, route === "/" ? "index.html" : `${route.slice(1)}.html`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, shell.replace(ROOT, () => `<div id="root">${render(route)}</div>`));
}

fs.rmSync("dist-ssr", { recursive: true, force: true });
console.log(`prerendered ${routes.length} pages`);
