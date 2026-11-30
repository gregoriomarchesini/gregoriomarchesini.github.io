import FadeUp from "@/components/FadeUp";
import { Github } from "lucide-react";
import Layout from "@/components/Layout";
import { codingPage } from "@/content/collections";

const { title, githubUrl, repos } = codingPage;

const Coding = () => (
  <Layout>
    <section className="container py-16 md:py-24 max-w-3xl">
      <FadeUp as="h1" i={0} className="text-4xl font-bold mb-4">
        {title}
      </FadeUp>
      <FadeUp as="a"
        href={githubUrl}
        target="_blank"
        rel="noreferrer"
        i={1}
        className="inline-flex items-center gap-2 text-primary hover:underline font-body text-sm mb-12"
      >
        <Github size={16} /> {githubUrl.replace(/^https?:\/\//, "")}
      </FadeUp>

      <div className="space-y-6">
        {repos.map((repo, i) => (
          <FadeUp as="a"
            key={repo.name}
            href={repo.url}
            target="_blank"
            rel="noreferrer"
            i={i + 2}
            className="block border border-border rounded-lg p-5 hover:shadow-md hover:border-primary/40 transition-all bg-card group"
          >
            <h2 className="font-bold font-body group-hover:text-primary transition-colors">{repo.name}</h2>
            <p className="text-sm text-muted-foreground font-body mt-1">{repo.description}</p>
          </FadeUp>
        ))}
      </div>
    </section>
  </Layout>
);

export default Coding;
