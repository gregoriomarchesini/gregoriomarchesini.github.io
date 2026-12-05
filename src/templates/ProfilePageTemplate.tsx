import FadeUp from "@/components/FadeUp";
import { ExternalLink, Github, Linkedin, MapPin } from "lucide-react";
import { responsiveImage } from "@/lib/images";
import Layout from "@/components/Layout";
import MarkdownContent from "@/templates/MarkdownContent";
import PushingGameEmbed from "@/components/PushingGameEmbed";
import DecompositionGameEmbed from "@/components/DecompositionGameEmbed";
import { Link } from "react-router-dom";

/**
 * A line `@[demo](name)` in about.md places one of the interactive demos
 * there, between the surrounding markdown. Unknown names are left as text.
 */
const DEMO_DIRECTIVE = /^@\[demo\]\((free-flyer-pushing|stl-decomposition)\)\s*$/m;

const DEMOS: Record<string, { embed: JSX.Element; caption: JSX.Element }> = {
  "free-flyer-pushing": {
    embed: <PushingGameEmbed compact />,
    caption: (
      <>
        A playable version of the controller from{" "}
        <a href="https://arxiv.org/abs/2609.24376" target="_blank" rel="noreferrer" className="text-primary hover:underline">
          <em>Multi-Agent Transportation of Free-Flyers in Microgravity Via Pushing Interaction Under Human-in-the-Loop Control</em>
        </a>
        : push the drifting target into the goal while a control barrier keeps it off the obstacle.{" "}
        <Link to="/demos/free-flyer-pushing" className="text-primary hover:underline">
          Full demo with the controller readout →
        </Link>
      </>
    ),
  },
  "stl-decomposition": {
    embed: <DecompositionGameEmbed compact />,
    caption: (
      <>
        The distributed task decomposition from{" "}
        <a href="https://arxiv.org/abs/2410.12563" target="_blank" rel="noreferrer" className="text-primary hover:underline">
          <em>A Communication Consistent Approach to Signal Temporal Logic Task Decomposition in Multi-Agent Systems</em>
        </a>
        : pick a formation and a communication tree, watch the edges split the tasks between rovers that cannot talk, then run the mission.{" "}
        <Link to="/demos/stl-decomposition" className="text-primary hover:underline">
          Full demo with the per-task readout →
        </Link>
      </>
    ),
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

        <div className="space-y-8">
          <FadeUp i={1}>
            <h1 className="text-4xl font-bold leading-tight md:text-5xl">{title}</h1>
            <p className="mt-2 text-lg text-muted-foreground">{role}</p>
            <p className="text-muted-foreground">{institution}</p>
          </FadeUp>

          {content.split(DEMO_DIRECTIVE).map((part, i) =>
            i % 2 === 1 ? (
              <FadeUp key={i} i={2 + i} className="mb-10">
                {DEMOS[part].embed}
                <p className="mt-3 font-body text-sm text-muted-foreground">{DEMOS[part].caption}</p>
              </FadeUp>
            ) : (
              part.trim() && (
                <FadeUp key={i} i={2 + i}>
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
