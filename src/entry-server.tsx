import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import App from "./App.tsx";
import { blogPosts, projects } from "./content/collections";

const staticRoutes = [
  "/",
  "/publications",
  "/projects",
  "/coding",
  "/cv",
  "/teaching",
  "/blog",
  "/art-gallery",
];

/** Every URL of the site. Blog posts and projects are discovered from the markdown. */
export const routes = [
  ...staticRoutes,
  ...blogPosts.map((post) => `/blog/${post.year}/${post.slug}`),
  ...projects.map((project) => `/projects/${project.slug}`),
];

/** Renders one URL to the HTML that goes inside `<div id="root">`. */
export function render(url: string): string {
  return renderToString(
    <StaticRouter location={url}>
      <App />
    </StaticRouter>,
  );
}
