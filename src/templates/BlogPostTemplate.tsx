import FadeUp from "@/components/FadeUp";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import Layout from "@/components/Layout";
import MarkdownContent from "@/templates/MarkdownContent";

interface BlogPostTemplateProps {
  title: string;
  date: string;
  readTime?: string;
  tags: string[];
  content: string;
}

const BlogPostTemplate = ({ title, date, readTime, tags, content }: BlogPostTemplateProps) => (
  <Layout>
    <section className="container max-w-3xl py-16 md:py-24">
      <FadeUp i={0}>
        <Link
          to="/blog"
          className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-primary"
        >
          <ArrowLeft size={16} />
          Back to Blog
        </Link>
      </FadeUp>

      <FadeUp as="h1" i={1}
        className="mb-2 text-4xl font-bold"
      >
        {title}
      </FadeUp>

      <FadeUp as="p" i={2}
        className="mb-4 mt-1 text-sm text-muted-foreground"
      >
        {date}
        {readTime ? ` · ${readTime}` : ""}
      </FadeUp>

      <FadeUp i={3}
        className="mb-10 flex flex-wrap gap-2"
      >
        {tags.map((tag) => (
          <span
            key={tag}
            className="rounded-full bg-primary/10 px-3 py-0.5 text-xs font-medium text-primary"
          >
            {tag}
          </span>
        ))}
      </FadeUp>

      <FadeUp i={4}>
        <MarkdownContent content={content} />
      </FadeUp>
    </section>
  </Layout>
);

export default BlogPostTemplate;
