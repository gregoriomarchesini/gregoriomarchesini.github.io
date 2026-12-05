import { Link } from "react-router-dom";
import FadeUp from "@/components/FadeUp";
import Layout from "@/components/Layout";
import DecompositionGameEmbed from "@/components/DecompositionGameEmbed";
import { COLOURS } from "@/lib/decomposition/draw";

const PAPER_URL = "https://arxiv.org/abs/2410.12563";
const CODE_URL = "https://github.com/gregoriomarchesini/distStlTaskDecomposition";

const DecompositionDemo = () => (
  <Layout>
    <section className="container py-16 md:py-24 max-w-5xl">
      <FadeUp as="h1" i={0} className="text-4xl font-bold mb-2">
        Split a formation task over a communication tree
      </FadeUp>
      <FadeUp
        as="p"
        i={1}
        className="text-muted-foreground font-body mb-3 max-w-3xl"
      >
        A playable, planar version of the distributed task decomposition in{" "}
        <a
          href={PAPER_URL}
          target="_blank"
          rel="noreferrer"
          className="text-primary hover:underline"
        >
          A Communication Consistent Approach to Signal Temporal Logic Task
          Decomposition in Multi-Agent Systems
        </a>
        . Six rovers receive a formation as a set of Signal Temporal Logic
        tasks, each saying that one rover must be at a given offset from
        another, always or eventually, within a time window. Some of those
        tasks couple rovers that cannot talk to each other. The decomposition
        rewrites each of them as a chain of smaller tasks along the path of the
        communication tree, so that every rover only has tasks with its
        neighbours. It is computed by the edges of the tree themselves, which
        only exchange messages with the adjacent edges.
      </FadeUp>
      <FadeUp
        as="p"
        i={2}
        className="text-sm text-muted-foreground font-body mb-8 max-w-3xl"
      >
        Pick a formation and a tree. <span style={{ color: COLOURS.critical }}>Dashed red</span> sets are the
        tasks that need decomposing. Press <em>Decompose</em> and watch each
        chain of <span style={{ color: COLOURS.chain }}>yellow</span> sets slide
        and shrink until its <span style={{ color: COLOURS.composite }}>blue</span>{" "}
        Minkowski sum fits inside the dashed set, while the penalties drop to
        zero. Then <em>Run mission</em>: the rovers follow only the decomposed
        tasks, and the original ones turn{" "}
        <span style={{ color: COLOURS.satisfied }}>green</span> when they are
        met. Try the star tree, where nothing needs decomposing, and the chain,
        where a task may travel five hops.
      </FadeUp>

      <FadeUp i={3}>
        <DecompositionGameEmbed />
      </FadeUp>

      <FadeUp
        as="div"
        i={4}
        className="mt-10 max-w-3xl font-body text-sm text-muted-foreground space-y-3"
      >
        <h2 className="text-base font-bold text-foreground">What is running</h2>
        <p>
          The decomposition is the paper&apos;s Algorithm 1, ported edge by
          edge from the{" "}
          <a href={CODE_URL} target="_blank" rel="noreferrer" className="text-primary hover:underline">
            published code
          </a>
          . Each sub-task is a translated and scaled copy of the original
          polytope (eq. 30). The chain along a path must satisfy the vertex
          inclusion condition of Prop. 4 (eq. 34), which couples the edges of
          the path; the edges that must hold several tasks at the same time add
          the conflicting-conjunction constraints (eq. 47). Every edge solves
          its local problem (eq. 55) with a penalty variable, swaps the
          consensus vectors and the Lagrange multipliers with the neighbouring
          edges, and steps the consensus with a diminishing learning rate. The
          cost maximises the sum of the scales (eq. 50). One change makes every
          local problem a linear program: the quadratic communication-radius
          constraint on the vertices is replaced by the sufficient linear
          condition that the centre norm plus the scaled vertex radius stays
          below the radius.
        </p>
        <p>
          The execution controller is not the one of the paper. It is a plain
          decentralised law: each edge of the tree aims its relative position
          at the point deepest inside all the decomposed sets it currently has
          to hold (the Chebyshev centre of their intersection), ramping each
          task in a few seconds before its window and dropping it after, with
          saturated speed. The sub-tasks of an eventually task are held at a
          common time, as eq. 32 of the paper requires. Each rover uses no
          information beyond its neighbours&apos; positions, which is the point
          of the decomposition. See the{" "}
          <Link to="/publications" className="text-primary hover:underline">
            publications
          </Link>{" "}
          page for the paper and the Martian mission video.
        </p>
      </FadeUp>
    </section>
  </Layout>
);

export default DecompositionDemo;
