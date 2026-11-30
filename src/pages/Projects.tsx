import FadeUp from "@/components/FadeUp";
import { ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import Layout from "@/components/Layout";
import { projects, projectsPage } from "@/content/collections";
import { responsiveImage } from "@/lib/images";
import InlineMarkdown from "@/templates/InlineMarkdown";
import MarkdownContent from "@/templates/MarkdownContent";

const { title, intro } = projectsPage;

const Projects = () => (
  <Layout>
    <section className="container py-16 md:py-24 max-w-4xl">
      <FadeUp as="h1" i={0} className="text-4xl font-bold mb-2">
        {title}
      </FadeUp>

      <FadeUp i={1}
        className="mb-12"
      >
        <MarkdownContent content={intro} className="prose-p:my-3 prose-p:text-muted-foreground" />
      </FadeUp>

      {["thesis", "explore"].map((cat) => (
        <div key={cat} className="mb-12">
          <FadeUp as="h2" i={2}
            className="text-sm font-body font-semibold tracking-wider uppercase text-primary mb-6"
          >
            {cat}
          </FadeUp>
          <div className="grid sm:grid-cols-2 gap-6">
            {projects
              .filter((p) => p.category === cat)
              .map((project, i) => (
                <FadeUp
                  key={project.title}
                  i={i + 3}
                  className="group overflow-hidden rounded-lg border border-border bg-card transition-shadow hover:shadow-lg"
                >
                  {/* The link stops before the details below: the company can
                      itself be a link, and links can't be nested. */}
                  <Link to={`/projects/${project.slug}`} className="block">
                    <img
                      {...responsiveImage(project.img, "(min-width: 640px) 400px, 100vw")}
                      alt={project.title}
                      loading="lazy"
                      decoding="async"
                      className="h-40 w-full object-cover"
                    />
                    <h3 className="flex items-center gap-1.5 px-4 pt-4 text-sm font-bold leading-snug transition-colors group-hover:text-primary">
                      {project.title}
                      <ExternalLink size={12} className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
                    </h3>
                  </Link>
                  <div className="px-4 pb-4">
                    {(project.student || project.company) && (
                      <p className="mt-2 text-xs font-body leading-5 text-muted-foreground">
                        {project.student && (
                          <span className="text-foreground/85">{project.student}</span>
                        )}
                        {project.student && project.company && <br />}
                        {project.company && <InlineMarkdown content={project.company} />}
                      </p>
                    )}
                    {project.status && (
                      <span className="mt-2 inline-block rounded-full bg-primary/10 px-3 py-0.5 text-xs font-medium text-primary font-body">
                        {project.status}
                      </span>
                    )}
                  </div>
                </FadeUp>
              ))}
          </div>
        </div>
      ))}
    </section>
  </Layout>
);

export default Projects;
