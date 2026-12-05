import type { Paper } from "@/content/collections";

/** Markdown bold and equal-contribution marks are presentation, not author names. */
function cleanAuthor(name: string): string {
  return name.replace(/\*\*/g, "").replace(/[†*]/g, "").trim();
}

/** "A, B, and C" / "A and B" / "A, B, et al." → BibTeX's "A and B and C". */
export function bibtexAuthors(authors: string): string {
  const names = authors
    .split(/,\s*(?:and\s+)?|\s+and\s+/)
    .map(cleanAuthor)
    .filter(Boolean)
    .map((name) => (/^et al\.?$/i.test(name) ? "others" : name));

  return names.join(" and ");
}

const STOP_WORDS = new Set(["a", "an", "the", "on", "of", "for", "via", "with", "in", "to"]);

/** e.g. marchesini2026sampling */
export function bibtexKey(paper: Paper): string {
  const firstAuthor = cleanAuthor(paper.authors.split(",")[0]);
  const surname = (firstAuthor.split(/\s+/).pop() ?? "paper").normalize("NFD").replace(/[^A-Za-z]/g, "");
  const word =
    paper.title
      .split(/[\s:-]+/)
      .map((w) => w.normalize("NFD").replace(/[^A-Za-z]/g, "").toLowerCase())
      .find((w) => w && !STOP_WORDS.has(w)) ?? "";

  return `${surname.toLowerCase()}${paper.year}${word}`;
}

/** BibTeX entry type for a publications.md section heading. */
export function bibtexType(groupHeading: string): "article" | "inproceedings" | "misc" {
  if (/journal/i.test(groupHeading)) return "article";
  if (/conference|proceedings/i.test(groupHeading)) return "inproceedings";
  return "misc";
}

/**
 * A BibTeX entry generated from the fields in publications.md. Titles are
 * wrapped in double braces so BibTeX styles keep their capitalisation.
 */
export function toBibtex(paper: Paper, groupHeading: string): string {
  const type = bibtexType(groupHeading);
  const arxivId = paper.arxivUrl?.match(/(\d{4}\.\d{4,5})/)?.[1];
  const doi = paper.doiUrl?.replace(/^https?:\/\/(dx\.)?doi\.org\//, "");

  const fields: [string, string | number | undefined][] = [
    ["title", `{${paper.title}}`],
    ["author", bibtexAuthors(paper.authors)],
    type === "article" ? ["journal", paper.venue] : type === "inproceedings" ? ["booktitle", paper.venue] : ["howpublished", paper.venue],
    ["year", paper.year],
    ["doi", doi],
    ...(arxivId && !doi
      ? ([
          ["eprint", arxivId],
          ["archivePrefix", "arXiv"],
        ] as [string, string][])
      : []),
    ["url", paper.ieeeUrl ?? paper.doiUrl ?? paper.arxivUrl ?? paper.url],
  ];

  const body = fields
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => `  ${key} = {${value}}`)
    .join(",\n");

  return `@${type}{${bibtexKey(paper)},\n${body}\n}`;
}
