/**
 * Vite plugin: makes every image under `public/assets/img/` fast to load
 * without anyone having to resize or convert anything by hand.
 *
 * For each JPG/PNG it writes resized WebP copies to `public/assets/img-opt/`
 * (git-ignored, regenerated on demand) and exposes a manifest of their sizes
 * as the `virtual:image-manifest` module. `src/lib/images.ts` uses that
 * manifest to turn a plain `/assets/img/foo.png` path — the one written in the
 * markdown — into a responsive `srcset`.
 *
 * Runs on `npm run dev` (and again whenever an image is added or changed) and
 * on `npm run build`. Images that are already up to date are skipped.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type { Plugin } from "vite";

const SOURCE_DIR = "public/assets/img";
const OUTPUT_DIR = "public/assets/img-opt";
const SOURCE_URL = "/assets/img";
const OUTPUT_URL = "/assets/img-opt";

/** Target widths in CSS pixels; an image is never enlarged past its own width. */
const WIDTHS = [480, 800, 1400];
const QUALITY = 80;

/**
 * Resized copies left behind by the old Jekyll site (`photo-480.webp`, …).
 * They are not sources, so they are not processed again.
 */
const LEGACY_VARIANT = /-(480|800|1400)\.webp$/i;
const SOURCE_IMAGE = /\.(jpe?g|png)$/i;

const VIRTUAL_ID = "virtual:image-manifest";
const RESOLVED_ID = "\0" + VIRTUAL_ID;

export interface ImageManifest {
  [url: string]: { width: number; height: number; variants: { width: number; url: string }[] };
}

function listImages(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];

  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listImages(full);
    return SOURCE_IMAGE.test(entry.name) && !LEGACY_VARIANT.test(entry.name) ? [full] : [];
  });
}

async function buildManifest(root: string): Promise<ImageManifest> {
  const sourceDir = path.join(root, SOURCE_DIR);
  const outputDir = path.join(root, OUTPUT_DIR);
  const manifest: ImageManifest = {};
  const expected = new Set<string>();

  for (const file of listImages(sourceDir)) {
    const relative = path.relative(sourceDir, file).split(path.sep).join("/");
    // `.rotate()` applies the camera's EXIF orientation, so portrait photos
    // stay upright once the metadata is stripped from the WebP copy.
    const image = sharp(file).rotate();
    const { info } = await image.clone().toBuffer({ resolveWithObject: true }).catch(() => ({ info: null }));
    if (!info) {
      console.warn(`[images] skipped unreadable image: ${relative}`);
      continue;
    }

    const widths = WIDTHS.filter((width) => width < info.width);
    if (info.width <= WIDTHS[WIDTHS.length - 1]) widths.push(info.width);

    const sourceTime = fs.statSync(file).mtimeMs;
    const variants = [];

    for (const width of widths) {
      // The original extension stays in the name so `a.jpg` and `a.png` don't collide.
      const name = `${relative}-${width}.webp`;
      const output = path.join(outputDir, name);
      expected.add(output);

      if (!fs.existsSync(output) || fs.statSync(output).mtimeMs < sourceTime) {
        fs.mkdirSync(path.dirname(output), { recursive: true });
        await image.clone().resize({ width }).webp({ quality: QUALITY }).toFile(output);
      }

      variants.push({ width, url: encodeURI(`${OUTPUT_URL}/${name}`) });
    }

    manifest[`${SOURCE_URL}/${relative}`] = { width: info.width, height: info.height, variants };
  }

  // Drop copies whose source image was deleted or renamed.
  for (const stale of listVariants(outputDir)) {
    if (!expected.has(stale)) fs.rmSync(stale);
  }

  return manifest;
}

function listVariants(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];

  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listVariants(full) : [full];
  });
}

export default function responsiveImages(): Plugin {
  let root = process.cwd();
  let manifest: Promise<ImageManifest> | undefined;

  return {
    name: "responsive-images",
    configResolved(config) {
      root = config.root;
    },
    buildStart() {
      manifest = buildManifest(root);
    },
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : undefined;
    },
    async load(id) {
      if (id !== RESOLVED_ID) return undefined;
      manifest ??= buildManifest(root);
      return `export default ${JSON.stringify(await manifest)};`;
    },
    configureServer(server) {
      const sourceDir = path.join(root, SOURCE_DIR) + path.sep;

      const refresh = (file: string) => {
        if (!file.startsWith(sourceDir) || !SOURCE_IMAGE.test(file)) return;

        manifest = buildManifest(root);
        const module = server.moduleGraph.getModuleById(RESOLVED_ID);
        if (module) server.moduleGraph.invalidateModule(module);
        void manifest.then(() => server.ws.send({ type: "full-reload" }));
      };

      server.watcher.on("add", refresh).on("change", refresh).on("unlink", refresh);
    },
  };
}
