import { Link } from "react-router-dom";
import FadeUp from "@/components/FadeUp";
import Layout from "@/components/Layout";
import PushingGameEmbed from "@/components/PushingGameEmbed";
import { MODE_COLOURS } from "@/lib/pushing/draw";

const PAPER_URL = "https://arxiv.org/abs/2609.24376";

const PushingDemo = () => (
  <Layout>
    <section className="container py-16 md:py-24 max-w-5xl">
      <FadeUp as="h1" i={0} className="text-4xl font-bold mb-2">
        Push a free-flyer around an obstacle
      </FadeUp>
      <FadeUp
        as="p"
        i={1}
        className="text-muted-foreground font-body mb-3 max-w-3xl"
      >
        A playable, planar version of the controller in{" "}
        <a
          href={PAPER_URL}
          target="_blank"
          rel="noreferrer"
          className="text-primary hover:underline"
        >
          Multi-Agent Transportation of Free-Flyers in Microgravity Via Pushing
          Interaction Under Human-in-the-Loop Control
        </a>
        . You are the human operator: you command a velocity for the drifting
        target. Four chaser robots can only <em>push</em> it, each from a fixed
        contact on the hull. The controller decides how hard each one pushes
        and, when the team is poorly placed for your command, sends the chasers
        to new contacts, during which the target coasts unactuated. A control
        barrier function keeps the target out of the obstacle no matter what you
        ask.
      </FadeUp>
      <FadeUp
        as="p"
        i={2}
        className="text-sm text-muted-foreground font-body mb-8 max-w-3xl"
      >
        Deliver the target into the goal ring and hold it still for a second.
        Try driving straight at the obstacle: the dotted line is where the
        target would coast in the next two seconds, and it turns red when the
        barrier takes over. Chasers are{" "}
        <span style={{ color: MODE_COLOURS.primary }}>green</span> in the
        primary mode, <span style={{ color: MODE_COLOURS.backup }}>orange</span>{" "}
        in the backup mode and{" "}
        <span style={{ color: MODE_COLOURS.reconfiguration }}>blue</span> while
        they relocate.
      </FadeUp>

      <FadeUp i={3}>
        <PushingGameEmbed />
      </FadeUp>

      <FadeUp
        as="div"
        i={4}
        className="mt-10 max-w-3xl font-body text-sm text-muted-foreground space-y-3"
      >
        <h2 className="text-base font-bold text-foreground">What is running</h2>
        <p>
          Everything in the box is the controller of the paper, reduced to the
          plane: the reference filter (eq. 8), the control Lyapunov constraints
          on the twist error, the barrier <em>b</em> (eq. 14) and its predictive
          version <em>b*</em> (eq. 22), the fixed-allocation thrust program (eq.
          35–36) and the three-mode hybrid automaton of Sec. V. The
          mixed-integer allocation program (eq. 20) is solved exactly by
          enumerating all 495 placements of four chasers over the twelve
          contacts, which is cheap in two dimensions. The controller runs at 100
          Hz in your browser; nothing is sent to a server.
        </p>
        <p>
          The code lives with the rest of this site. See the{" "}
          <Link to="/publications" className="text-primary hover:underline">
            publications
          </Link>{" "}
          page for the paper and the full three-dimensional implementation.
        </p>
      </FadeUp>
    </section>
  </Layout>
);

export default PushingDemo;
