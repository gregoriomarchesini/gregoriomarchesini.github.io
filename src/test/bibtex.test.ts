import { describe, expect, it } from "vitest";
import { bibtexAuthors, bibtexKey, toBibtex } from "@/lib/bibtex";
import type { Paper } from "@/content/collections";

const paper: Paper = {
  title: "Corridor MPC for Multi-Agent Inspection of Orbiting Structures",
  authors: "**G. Marchesini**, P. Roque, and D. V. Dimarogonas",
  venue: "IEEE Conference on Decision and Control (CDC)",
  year: 2023,
  doiUrl: "https://doi.org/10.1109/CDC49753.2023.10383291",
  arxivUrl: "https://arxiv.org/abs/2402.17596",
};

describe("bibtex", () => {
  it("converts the author list", () => {
    expect(bibtexAuthors(paper.authors)).toBe("G. Marchesini and P. Roque and D. V. Dimarogonas");
    expect(bibtexAuthors("I. Jang†, **G. Marchesini**†, et al.")).toBe("I. Jang and G. Marchesini and others");
    expect(bibtexAuthors("A. B and C. D")).toBe("A. B and C. D");
  });

  it("builds a key from surname, year and first content word", () => {
    expect(bibtexKey(paper)).toBe("marchesini2023corridor");
    expect(bibtexKey({ ...paper, title: "A Reactive Mechanism" })).toBe("marchesini2023reactive");
  });

  it("picks the entry type from the section and prefers the DOI over the eprint", () => {
    const bib = toBibtex(paper, "Conference Papers");
    expect(bib.startsWith("@inproceedings{marchesini2023corridor,")).toBe(true);
    expect(bib).toContain("booktitle = {IEEE Conference on Decision and Control (CDC)}");
    expect(bib).toContain("doi = {10.1109/CDC49753.2023.10383291}");
    expect(bib).not.toContain("eprint");
  });

  it("uses arXiv eprint fields for preprints", () => {
    const bib = toBibtex({ ...paper, doiUrl: undefined }, "Preprints");
    expect(bib.startsWith("@misc{")).toBe(true);
    expect(bib).toContain("eprint = {2402.17596}");
  });
});
