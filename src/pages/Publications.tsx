import { useState, type ReactNode } from "react";
import { Check, Code2, Copy, ExternalLink, FileText, Gamepad2, Quote, Video } from "lucide-react";
import { Link } from "react-router-dom";
import FadeUp from "@/components/FadeUp";
import Layout from "@/components/Layout";
import { publicationsPage, type Paper } from "@/content/collections";
import { toBibtex } from "@/lib/bibtex";
import { responsiveImage } from "@/lib/images";
import InlineMarkdown from "@/templates/InlineMarkdown";

const { title, intro, groups } = publicationsPage;

/**
 * First stagger slot of each group, so the fade-in stays continuous across
 * section boundaries. Slots 0 and 1 belong to the page title and intro; each
 * group then consumes one slot for its heading plus one per paper.
 */
const slotOf = groups.reduce<number[]>((slots, _, i) => {
  const previous = i === 0 ? 2 : slots[i - 1] + groups[i - 1].papers.length + 1;
  return [...slots, previous];
}, []);

const buttonClass =
  "inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground/80 transition-colors hover:border-primary hover:text-primary";

const LinkButton = ({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className={buttonClass}>
    {icon}
    {children}
  </a>
);

/** Fixed-size thumbnail; papers without a preview get a tile with their venue. */
const Thumbnail = ({ paper, href }: { paper: Paper; href?: string }) => {
  const content = paper.previewImg ? (
    <img
      {...responsiveImage(paper.previewImg, "(min-width: 768px) 176px, 100vw")}
      alt=""
      loading="lazy"
      decoding="async"
      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
    />
  ) : (
    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-primary/15 to-primary/5">
      <span className="font-display text-2xl font-bold text-primary">{paper.short ?? paper.year}</span>
      {paper.short && <span className="mt-1 text-xs font-body text-muted-foreground">{paper.year}</span>}
    </div>
  );

  const frame = "group block aspect-[4/3] w-full overflow-hidden rounded-md border border-border bg-card md:w-44";

  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={frame} tabIndex={-1} aria-hidden>
      {content}
    </a>
  ) : (
    <div className={frame}>{content}</div>
  );
};

const PaperEntry = ({ paper, heading, i }: { paper: Paper; heading: string; i: number }) => {
  const [showBib, setShowBib] = useState(false);
  const [copied, setCopied] = useState(false);
  const primaryUrl = paper.ieeeUrl ?? paper.doiUrl ?? paper.arxivUrl ?? paper.url;
  const bibtex = toBibtex(paper, heading);

  const copy = async () => {
    await navigator.clipboard.writeText(bibtex);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <FadeUp as="article" i={i} className="grid gap-5 md:grid-cols-[176px_1fr]">
      <Thumbnail paper={paper} href={primaryUrl} />

      <div className="min-w-0 space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-body">
          {paper.short && (
            <span className="rounded bg-primary/10 px-2 py-0.5 font-semibold uppercase tracking-wide text-primary">
              {paper.short}
            </span>
          )}
          <span className="font-medium text-muted-foreground">{paper.year}</span>
        </div>

        <h3 className="text-lg font-bold leading-snug">
          {primaryUrl ? (
            <a href={primaryUrl} target="_blank" rel="noreferrer" className="transition-colors hover:text-primary">
              {paper.title}
            </a>
          ) : (
            paper.title
          )}
        </h3>

        <p className="text-sm text-muted-foreground font-body leading-relaxed">
          <InlineMarkdown
            content={paper.authors}
            className="[&_strong]:font-semibold [&_strong]:text-foreground"
          />
        </p>

        <p className="text-sm font-body italic text-foreground/80">{paper.venue}</p>

        {paper.note && <p className="text-xs font-body text-muted-foreground">{paper.note}</p>}

        <div className="flex flex-wrap gap-2 pt-2 font-body">
          {paper.arxivUrl && (
            <LinkButton href={paper.arxivUrl} icon={<FileText size={13} />}>
              arXiv
            </LinkButton>
          )}
          {/* IEEE papers link straight to Xplore; the DOI resolves to the
              same page, so only one of the two is shown. */}
          {paper.ieeeUrl ? (
            <LinkButton href={paper.ieeeUrl} icon={<ExternalLink size={13} />}>
              IEEE Xplore
            </LinkButton>
          ) : (
            paper.doiUrl && (
              <LinkButton href={paper.doiUrl} icon={<ExternalLink size={13} />}>
                DOI
              </LinkButton>
            )
          )}
          {paper.url && (
            <LinkButton href={paper.url} icon={<ExternalLink size={13} />}>
              Link
            </LinkButton>
          )}
          {paper.codeUrl && (
            <LinkButton href={paper.codeUrl} icon={<Code2 size={13} />}>
              Code
            </LinkButton>
          )}
          {paper.videoUrl && (
            <LinkButton href={paper.videoUrl} icon={<Video size={13} />}>
              Video
            </LinkButton>
          )}
          {paper.demoUrl &&
            (paper.demoUrl.startsWith("/") ? (
              <Link to={paper.demoUrl} className={buttonClass}>
                <Gamepad2 size={13} /> Demo
              </Link>
            ) : (
              <LinkButton href={paper.demoUrl} icon={<Gamepad2 size={13} />}>
                Demo
              </LinkButton>
            ))}
          <button
            type="button"
            onClick={() => setShowBib((v) => !v)}
            aria-expanded={showBib}
            className={`${buttonClass} ${showBib ? "border-primary text-primary" : ""}`}
          >
            <Quote size={13} /> Cite
          </button>
        </div>

        {showBib && (
          <div className="relative mt-3">
            <pre className="overflow-x-auto rounded-md border border-border bg-card p-4 pr-12 text-xs leading-relaxed text-foreground/85">
              {bibtex}
            </pre>
            <button
              type="button"
              onClick={copy}
              aria-label="Copy BibTeX"
              className="absolute right-2 top-2 rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
          </div>
        )}
      </div>
    </FadeUp>
  );
};

const Publications = () => (
  <Layout>
    <section className="container py-16 md:py-24 max-w-4xl">
      <FadeUp as="h1" i={0} className="text-4xl font-bold mb-2">
        {title}
      </FadeUp>
      <FadeUp as="p" i={1} className="text-muted-foreground font-body mb-12">
        <InlineMarkdown content={intro} />
      </FadeUp>

      <div className="space-y-16">
        {groups.map((group, g) => (
          <section key={group.heading}>
            <FadeUp
              as="h2"
              i={slotOf[g]}
              className="flex items-baseline justify-between border-b border-border pb-2 mb-8 text-sm font-semibold uppercase tracking-[0.15em] text-muted-foreground"
            >
              {group.heading}
              <span className="font-body text-xs font-normal tracking-normal">{group.papers.length}</span>
            </FadeUp>

            <div className="space-y-10">
              {group.papers.map((paper, i) => (
                <PaperEntry key={paper.title} paper={paper} heading={group.heading} i={slotOf[g] + 1 + i} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </section>
  </Layout>
);

export default Publications;
