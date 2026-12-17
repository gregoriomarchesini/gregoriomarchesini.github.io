import { responsiveImageAttributes } from "@/lib/images";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function extractYoutubeId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&?/]+)/);
  return match?.[1] ?? trimmed;
}

function isYoutubeUrl(input: string): boolean {
  return /(?:youtube\.com\/watch\?v=|youtu\.be\/)/.test(input.trim());
}

/**
 * A YouTube player that costs one thumbnail until it is actually used: the
 * real player (over a megabyte of scripts per video) is only loaded when the
 * visitor presses play. `MarkdownContent` handles the click and swaps the
 * button for the iframe.
 */
function renderYouTubePlayer(input: string, title = "YouTube video player"): string {
  const videoId = escapeHtml(extractYoutubeId(input));
  const safeTitle = escapeHtml(title);

  return `
    <div class="overflow-hidden rounded-lg border border-border">
      <button
        type="button"
        data-youtube-id="${videoId}"
        data-youtube-title="${safeTitle}"
        aria-label="Play video: ${safeTitle}"
        class="group relative block aspect-video w-full bg-black"
      >
        <img
          src="https://i.ytimg.com/vi/${videoId}/hqdefault.jpg"
          alt=""
          loading="lazy"
          decoding="async"
          class="absolute inset-0 m-0 h-full w-full object-cover transition-opacity group-hover:opacity-80"
        />
        <span class="absolute inset-0 flex items-center justify-center">
          <span class="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-red-600 shadow-lg transition-transform group-hover:scale-110">
            <svg viewBox="0 0 24 24" class="h-7 w-7 fill-current" aria-hidden="true">
              <path d="M8 5v14l11-7z"></path>
            </svg>
          </span>
        </span>
      </button>
    </div>
  `;
}

/** The iframe a `renderYouTubePlayer` button turns into once it is clicked. */
export function youTubeIframe(videoId: string, title: string): string {
  return `
    <iframe
      class="aspect-video h-full w-full"
      src="https://www.youtube.com/embed/${escapeHtml(videoId)}?autoplay=1"
      title="${escapeHtml(title)}"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
      allowfullscreen
    ></iframe>
  `;
}

function renderYouTubeEmbed(input: string): string {
  return `<div class="not-prose my-8">${renderYouTubePlayer(input)}</div>`;
}

/**
 * Renders a `:::videos` fence as a responsive grid of players, two per row on
 * `sm` and up. Opts out of `prose` so typography's figure margins don't fight
 * the grid gap — caption styling is applied explicitly instead.
 */
function renderVideoGrid(items: { url: string; caption?: string }[]): string {
  const cells = items
    .map(
      ({ url, caption }) => `
        <figure class="m-0">
          ${renderYouTubePlayer(url, caption)}
          ${caption ? `<figcaption class="mt-3 text-sm leading-6 text-muted-foreground">${renderInline(caption)}</figcaption>` : ""}
        </figure>
      `,
    )
    .join("");

  return `<div class="not-prose my-8 grid gap-6 sm:grid-cols-2">${cells}</div>`;
}

function renderYouTubePreview(url: string, label?: string): string {
  const videoId = extractYoutubeId(url);
  const safeUrl = escapeHtml(url.trim());
  const safeLabel = escapeHtml(label?.trim() || "Watch on YouTube");

  return `
    <a
      href="${safeUrl}"
      target="_blank"
      rel="noreferrer"
      class="group my-8 block overflow-hidden rounded-lg border border-border bg-card no-underline"
    >
      <div class="relative">
        <img
          src="https://img.youtube.com/vi/${videoId}/hqdefault.jpg"
          alt="${safeLabel}"
          loading="lazy"
          decoding="async"
          class="h-auto w-full transition-transform duration-300 group-hover:scale-[1.01]"
        />
        <div class="absolute inset-0 flex items-center justify-center bg-black/20 transition-colors group-hover:bg-black/10">
          <div class="flex h-16 w-16 items-center justify-center rounded-full bg-white/92 text-red-600 shadow-lg">
            <svg viewBox="0 0 24 24" class="h-8 w-8 fill-current" aria-hidden="true">
              <path d="M8 5v14l11-7z"></path>
            </svg>
          </div>
        </div>
      </div>
      <div class="px-4 py-3 text-sm text-muted-foreground">
        ${safeLabel}
      </div>
    </a>
  `;
}

function renderIframeEmbed(input: string): string {
  const src = escapeHtml(input.trim());
  return `
    <div class="my-8 overflow-hidden rounded-lg border border-border">
      <iframe
        class="h-[560px] w-full bg-background"
        src="${src}"
        title="Embedded content"
        loading="lazy"
      ></iframe>
    </div>
  `;
}

/**
 * A self-hosted video (`@[video](/assets/video/foo.mp4)`). Nothing but the
 * poster is downloaded until the visitor presses play. The poster is optional:
 * `@[video](/assets/video/foo.mp4 /assets/img/foo_poster.jpg)`.
 */
function renderVideoEmbed(input: string): string {
  const [src, poster] = input.trim().split(/\s+/);
  return `
    <div class="not-prose my-8 overflow-hidden rounded-lg border border-border">
      <video
        class="block aspect-video w-full bg-black"
        src="${escapeHtml(src)}"
        ${poster ? `poster="${escapeHtml(poster)}"` : ""}
        controls
        playsinline
        preload="${poster ? "none" : "metadata"}"
      ></video>
    </div>
  `;
}

export function renderInline(markdown: string): string {
  const codeTokens: string[] = [];
  let text = markdown.replace(/`([^`]+)`/g, (_, code: string) => {
    const token = `__CODE_TOKEN_${codeTokens.length}__`;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return token;
  });

  text = escapeHtml(text);
  text = text.replace(
    /!\[([^\]]*)\]\(([^)]+)\)/g,
    (_, alt: string, src: string) =>
      `<img ${responsiveImageAttributes(src, "(min-width: 768px) 720px, 100vw")} alt="${alt}" loading="lazy" decoding="async" class="rounded-lg border border-border" />`,
  );
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label: string, href: string) =>
    /^https?:\/\//.test(href)
      ? `<a href="${href}" target="_blank" rel="noreferrer">${label}</a>`
      : `<a href="${href}">${label}</a>`,
  );
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/(^|[^\*])\*([^*]+)\*/g, "$1<em>$2</em>");

  for (let i = 0; i < codeTokens.length; i += 1) {
    text = text.replace(`__CODE_TOKEN_${i}__`, codeTokens[i]);
  }

  return text;
}

function isUnorderedList(line: string): boolean {
  return /^[-*]\s+/.test(line);
}

function isOrderedList(line: string): boolean {
  return /^\d+\.\s+/.test(line);
}

function isTableRow(line: string): boolean {
  return /^\|(.+)\|$/.test(line.trim());
}

function isTableDivider(line: string): boolean {
  return /^\|(?:\s*:?-{3,}:?\s*\|)+$/.test(line.trim());
}

function parseTableCells(line: string): string[] {
  return line
    .trim()
    .slice(1, -1)
    .split("|")
    .map((cell) => cell.trim());
}

function isBlockBoundary(line: string): boolean {
  return (
    line.trim() === "" ||
    /^#{1,6}\s+/.test(line) ||
    /^```/.test(line) ||
    /^:::\s*(chips|videos)\s*$/.test(line.trim()) ||
    /^:::\s*$/.test(line.trim()) ||
    /^>\s?/.test(line) ||
    isTableRow(line) ||
    isUnorderedList(line) ||
    isOrderedList(line) ||
    /^@\[(youtube|iframe|video)\]\((.+)\)$/.test(line.trim()) ||
    /^---+$/.test(line.trim())
  );
}

export function renderMarkdown(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();

    if (!trimmed) {
      index += 1;
      continue;
    }

    if (/^@\[(youtube|iframe|video)\]\((.+)\)$/.test(trimmed)) {
      const match = trimmed.match(/^@\[(youtube|iframe|video)\]\((.+)\)$/);
      if (match) {
        const render = { youtube: renderYouTubeEmbed, iframe: renderIframeEmbed, video: renderVideoEmbed }[match[1]];
        if (render) html.push(render(match[2]));
      }
      index += 1;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      html.push("<hr />");
      index += 1;
      continue;
    }

    if (/^:::\s*chips\s*$/.test(trimmed)) {
      const items: string[] = [];
      index += 1;

      while (index < lines.length && !/^:::\s*$/.test(lines[index].trim())) {
        const item = lines[index].trim();
        if (item) items.push(item.replace(/^[-*]\s+/, "").trim());
        index += 1;
      }

      if (index < lines.length) index += 1;

      html.push(`
        <div class="chip-grid">
          ${items.map((item) => `<span class="chip">${renderInline(item)}</span>`).join("")}
        </div>
      `);
      continue;
    }

    if (/^:::\s*videos\s*$/.test(trimmed)) {
      const items: { url: string; caption?: string }[] = [];
      index += 1;

      while (index < lines.length && !/^:::\s*$/.test(lines[index].trim())) {
        const item = lines[index].trim().replace(/^[-*]\s+/, "").trim();
        if (item) {
          const link = item.match(/^\[([^\]]*)\]\((.+)\)$/);
          items.push(link ? { caption: link[1], url: link[2] } : { url: item });
        }
        index += 1;
      }

      if (index < lines.length) index += 1;

      html.push(renderVideoGrid(items));
      continue;
    }

    if (index + 1 < lines.length && isTableRow(line) && isTableDivider(lines[index + 1])) {
      const headerCells = parseTableCells(line);
      index += 2;

      const rows: string[] = [];
      while (index < lines.length && isTableRow(lines[index])) {
        const cells = parseTableCells(lines[index]);
        rows.push(`<tr>${cells.map((cell) => `<td>${renderInline(cell)}</td>`).join("")}</tr>`);
        index += 1;
      }

      html.push(`
        <table>
          <thead>
            <tr>${headerCells.map((cell) => `<th>${renderInline(cell)}</th>`).join("")}</tr>
          </thead>
          <tbody>
            ${rows.join("")}
          </tbody>
        </table>
      `);
      continue;
    }

    if (/^```/.test(trimmed)) {
      const language = trimmed.slice(3).trim();
      const buffer: string[] = [];
      index += 1;

      while (index < lines.length && !/^```/.test(lines[index].trim())) {
        buffer.push(lines[index]);
        index += 1;
      }

      if (index < lines.length) index += 1;

      const code = escapeHtml(buffer.join("\n"));
      const className = language ? ` class="language-${language}"` : "";
      html.push(`<pre><code${className}>${code}</code></pre>`);
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      html.push(`<h${level}>${renderInline(heading[2].trim())}</h${level}>`);
      index += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const buffer: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index])) {
        buffer.push(lines[index].replace(/^>\s?/, ""));
        index += 1;
      }

      html.push(`<blockquote>${renderMarkdown(buffer.join("\n"))}</blockquote>`);
      continue;
    }

    if (isUnorderedList(line)) {
      const items: string[] = [];
      while (index < lines.length && isUnorderedList(lines[index])) {
        items.push(`<li>${renderInline(lines[index].replace(/^[-*]\s+/, "").trim())}</li>`);
        index += 1;
      }

      html.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    if (isOrderedList(line)) {
      const items: string[] = [];
      while (index < lines.length && isOrderedList(lines[index])) {
        items.push(`<li>${renderInline(lines[index].replace(/^\d+\.\s+/, "").trim())}</li>`);
        index += 1;
      }

      html.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && !isBlockBoundary(lines[index])) {
      paragraph.push(lines[index].trim());
      index += 1;
    }

    const paragraphText = paragraph.join(" ").trim();
    const youtubeLinkOnly = paragraphText.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);

    if (youtubeLinkOnly && isYoutubeUrl(youtubeLinkOnly[2])) {
      html.push(renderYouTubePreview(youtubeLinkOnly[2], youtubeLinkOnly[1]));
      continue;
    }

    html.push(`<p>${renderInline(paragraphText)}</p>`);
  }

  return html.join("\n");
}
