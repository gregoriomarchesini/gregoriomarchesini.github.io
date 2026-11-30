import manifest from "virtual:image-manifest";

export interface ResponsiveImage {
  src: string;
  srcSet?: string;
  sizes?: string;
  width?: number;
  height?: number;
}

/**
 * Turns an image path as written in the content (`/assets/img/foo.png`) into
 * the attributes of a responsive image: resized WebP candidates plus the
 * intrinsic size, so the browser downloads only what it needs and reserves the
 * right space before the image arrives.
 *
 * The resized copies are produced automatically by `scripts/responsive-images.ts`.
 * Anything it doesn't know — external URLs, GIFs, SVGs — is passed through as is.
 *
 * @param sizes How wide the image is displayed, in CSS `sizes` syntax.
 */
export function responsiveImage(src: string, sizes = "100vw"): ResponsiveImage {
  const entry = manifest[src];
  if (!entry || entry.variants.length === 0) return { src };

  const largest = entry.variants[entry.variants.length - 1];

  return {
    src: largest.url,
    srcSet: entry.variants.map((variant) => `${variant.url} ${variant.width}w`).join(", "),
    sizes,
    width: entry.width,
    height: entry.height,
  };
}

/** Same as `responsiveImage`, as an HTML attribute string for the markdown renderer. */
export function responsiveImageAttributes(src: string, sizes?: string): string {
  const image = responsiveImage(src, sizes);

  return [
    `src="${image.src}"`,
    image.srcSet && `srcset="${image.srcSet}"`,
    image.sizes && `sizes="${image.sizes}"`,
    image.width && `width="${image.width}"`,
    image.height && `height="${image.height}"`,
  ]
    .filter(Boolean)
    .join(" ");
}
