import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import App from "./App.tsx";
import { projects } from "./content/collections";

const staticRoutes = [
  "/",
  "/publications",
  "/projects",
  "/cv",
  "/teaching",
  "/art-gallery",
  "/demos/free-flyer-pushing",
  "/demos/stl-decomposition",
];

/** Every URL of the site. Projects are discovered from the markdown. */
export const routes = [
  ...staticRoutes,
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
