import { Route, Routes } from "react-router-dom";
import Index from "./pages/Index.tsx";
import Publications from "./pages/Publications.tsx";
import Projects from "./pages/Projects.tsx";
import ProjectPost from "./pages/ProjectPost.tsx";
import CV from "./pages/CV.tsx";
import Teaching from "./pages/Teaching.tsx";
import ArtGallery from "./pages/ArtGallery.tsx";
import PushingDemo from "./pages/PushingDemo.tsx";
import DecompositionDemo from "./pages/DecompositionDemo.tsx";
import NotFound from "./pages/NotFound.tsx";

/**
 * The route table. The router itself is supplied by the caller: the browser
 * entry (`main.tsx`) and the build-time prerenderer (`entry-server.tsx`).
 *
 * A new top-level page also needs a line in `staticRoutes` in
 * `entry-server.tsx` so it gets its own prerendered HTML file.
 */
const App = () => (
  <Routes>
    <Route path="/" element={<Index />} />
    <Route path="/publications" element={<Publications />} />
    <Route path="/projects" element={<Projects />} />
    <Route path="/projects/:slug" element={<ProjectPost />} />
    <Route path="/cv" element={<CV />} />
    <Route path="/teaching" element={<Teaching />} />
    <Route path="/art-gallery" element={<ArtGallery />} />
    <Route path="/demos/free-flyer-pushing" element={<PushingDemo />} />
    <Route path="/demos/stl-decomposition" element={<DecompositionDemo />} />
    <Route path="*" element={<NotFound />} />
  </Routes>
);

export default App;
