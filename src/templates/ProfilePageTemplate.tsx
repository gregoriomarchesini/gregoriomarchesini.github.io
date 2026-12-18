import FadeUp from "@/components/FadeUp";
import { ExternalLink, Github, Linkedin, MapPin } from "lucide-react";
import { responsiveImage } from "@/lib/images";
import Layout from "@/components/Layout";
import MarkdownContent from "@/templates/MarkdownContent";

/**
 * A line `@[demo](name)` in about.md places one of the interactive demos
 * there, between the surrounding markdown. Unknown names are left as text.
 */
const DEMO_DIRECTIVE = /^@\[demo\]\((free-flyer-pushing|stl-decomposition|kpiece-stl)\)\s*$/m;

const DEMOS: Record<string, { title: string; href: string; caption: string }> = {
  "kpiece-stl": {
    title: "Plan robot motions with KPIECE-STL",
    href: "/demos/kpiece-stl/index.html",
    caption: "Choose a scenario, edit a Signal Temporal Logic task or move obstacles, then build funnels and plan directly in your browser.",
  },
  "free-flyer-pushing": {
    title: "Push a free-flyer around an obstacle",
    href: "/demos/free-flyer-pushing",
    caption: "Steer a drifting target into the goal while a team of robots pushes it and a control barrier keeps it clear of the obstacle.",
  },
  "stl-decomposition": {
    title: "Split a formation task over a communication tree",
    href: "/demos/stl-decomposition",
    caption: "Pick a formation and a communication tree, watch the edges split the tasks between rovers, then run the mission.",
  },
};

interface ProfilePageTemplateProps {
  title: string;
  role: string;
  institution: string;
  image: string;
  location: string;
  githubUrl: string;
  scholarUrl: string;
  linkedinUrl?: string;
  content: string;
}

const ProfilePageTemplate = ({
  title,
  role,
  institution,
  image,
  location,
  githubUrl,
  scholarUrl,
  linkedinUrl,
  content,
}: ProfilePageTemplateProps) => (
  <Layout>
    <section className="container py-16 md:py-24">
      <div className="grid items-start gap-12 md:grid-cols-[280px_1fr] md:gap-16">
        <FadeUp as="aside" i={0}>
          <img
            {...responsiveImage(image, "(min-width: 768px) 280px, 100vw")}
            alt={title}
            // The page's main image: fetch it first. (Lowercase because React 18
            // doesn't know the camelCase `fetchPriority` prop yet.)
            {...{ fetchpriority: "high" }}
            className="w-full rounded-lg object-cover shadow-lg"
          />
          <div className="mt-6 flex flex-col gap-2 text-sm text-muted-foreground">
            <span className="flex items-center gap-2">
              <MapPin size={15} className="shrink-0 text-primary" />
              {location}
            </span>
            <a href={githubUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline">
              <Github size={15} />
              GitHub
            </a>
            <a href={scholarUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline">
              <ExternalLink size={15} />
              Google Scholar
            </a>
            {linkedinUrl && (
              <a href={linkedinUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline">
                <Linkedin size={15} />
                LinkedIn
              </a>
            )}
          </div>
        </FadeUp>

        <div className="grid min-w-0 gap-x-6 gap-y-8 sm:grid-cols-2">
          <FadeUp i={1} className="sm:col-span-2">
            <h1 className="text-4xl font-bold leading-tight md:text-5xl">{title}</h1>
            <p className="mt-2 text-lg text-muted-foreground">{role}</p>
            <p className="text-muted-foreground">{institution}</p>
          </FadeUp>

          {content.split(DEMO_DIRECTIVE).map((part, i) =>
            i % 2 === 1 ? (
              <FadeUp key={i} i={2 + i} className="min-w-0">
                <a
                  href={DEMOS[part].href}
                  className="group block overflow-hidden rounded-lg border border-border bg-card transition-shadow hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-4"
                >
                  <div className="relative overflow-hidden">
                    <img
                      src={`/assets/demo-previews/${part}.webp`}
                      alt={`Preview of ${DEMOS[part].title}`}
                      loading="lazy"
                      width={1200}
                      height={675}
                      className="aspect-video w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                    <span className="absolute bottom-3 right-3 rounded-full bg-background/95 px-3 py-1.5 text-xs font-semibold text-foreground shadow">
                      Play demo →
                    </span>
                  </div>
                  <div className="p-4">
                    <h3 className="font-display text-base font-bold text-foreground">{DEMOS[part].title}</h3>
                    <p className="mt-2 font-body text-sm text-muted-foreground">{DEMOS[part].caption}</p>
                  </div>
                </a>
              </FadeUp>
            ) : (
              part.trim() && (
                <FadeUp key={i} i={2 + i} className="sm:col-span-2">
                  <MarkdownContent content={part} />
                </FadeUp>
              )
            ),
          )}
        </div>
      </div>
    </section>
  </Layout>
);

export default ProfilePageTemplate;
