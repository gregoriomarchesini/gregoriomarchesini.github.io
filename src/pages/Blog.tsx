import FadeUp from "@/components/FadeUp";
import { Link } from "react-router-dom";
import Layout from "@/components/Layout";
import { blogPosts } from "@/content/collections";

const Blog = () => (
  <Layout>
    <section className="container py-16 md:py-24 max-w-3xl">
      <FadeUp as="h1" i={0} className="text-4xl font-bold mb-2">
        Blog
      </FadeUp>
      <FadeUp as="p" i={1} className="text-muted-foreground font-body italic mb-12">
        Not all those who wonder are lost…
      </FadeUp>

      <div className="space-y-8">
        {blogPosts.map((post, i) => (
          <FadeUp
            key={post.title}
            i={i + 2}
          >
            <Link
              to={`/blog/${post.year}/${post.slug}`}
              className="block border-l-2 border-primary/30 pl-6 py-2 group hover:border-primary transition-colors"
            >
              <h2 className="text-lg font-bold group-hover:text-primary transition-colors">
                {post.title}
              </h2>
              <p className="text-sm text-muted-foreground font-body mt-1">
                {post.date} · {post.readTime}
              </p>
              <div className="flex gap-2 mt-2">
                {post.tags.map((tag) => (
                  <span key={tag} className="rounded-full bg-primary/10 px-3 py-0.5 text-xs font-medium text-primary font-body">
                    {tag}
                  </span>
                ))}
              </div>
            </Link>
          </FadeUp>
        ))}
      </div>
    </section>
  </Layout>
);

export default Blog;
