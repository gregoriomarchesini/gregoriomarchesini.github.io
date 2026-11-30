import FadeUp from "@/components/FadeUp";
import { ExternalLink, Github, Linkedin, MapPin } from "lucide-react";
import { responsiveImage } from "@/lib/images";
import Layout from "@/components/Layout";
import MarkdownContent from "@/templates/MarkdownContent";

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

          <FadeUp i={2}>
            <MarkdownContent content={content} />
          </FadeUp>
        </div>
      </div>
    </section>
  </Layout>
);

export default ProfilePageTemplate;
