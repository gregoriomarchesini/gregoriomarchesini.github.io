import FadeUp from "@/components/FadeUp";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import Layout from "@/components/Layout";
import InlineMarkdown from "@/templates/InlineMarkdown";
import MarkdownContent from "@/templates/MarkdownContent";

interface ProjectPageTemplateProps {
  title: string;
  subtitle?: string;
  student?: string;
  cosupervisor?: string;
  company?: string;
  content: string;
}

const ProjectPageTemplate = ({
  title,
  subtitle,
  student,
  cosupervisor,
  company,
  content,
}: ProjectPageTemplateProps) => (
  <Layout>
    <section className="container max-w-3xl py-16 md:py-24">
      <FadeUp i={0}>
        <Link
          to="/projects"
          className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-primary"
        >
          <ArrowLeft size={16} />
          Back to Projects
        </Link>
      </FadeUp>

      <FadeUp as="h1" i={1}
        className="mb-2 text-4xl font-bold"
      >
        {title}
      </FadeUp>

      {subtitle && (
        <FadeUp as="p" i={2}
          className="mb-8 text-muted-foreground"
        >
          {subtitle}
        </FadeUp>
      )}

      {(student || cosupervisor || company) && (
        <FadeUp i={3}
          className="mb-10 grid gap-4 rounded-lg border border-border bg-card p-5 sm:grid-cols-2"
        >
          {student && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">Student</p>
              <p className="mt-1 text-sm text-foreground/85">{student}</p>
            </div>
          )}
          {cosupervisor && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">Co-supervisor</p>
              <p className="mt-1 text-sm text-foreground/85">{cosupervisor}</p>
            </div>
          )}
          {company && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">Supported by</p>
              <p className="mt-1 text-sm text-foreground/85">
                <InlineMarkdown content={company} />
              </p>
            </div>
          )}
        </FadeUp>
      )}

      <FadeUp i={4}>
        <MarkdownContent content={content} />
      </FadeUp>
    </section>
  </Layout>
);

export default ProjectPageTemplate;
