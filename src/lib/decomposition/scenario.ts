/**
 * The scenarios of the decomposition demo: a team of rovers, the
 * communication trees the visitor can pick and the formations, each given as
 * a set of collaborative STL tasks.
 */

import type { Tree } from "./decomposition";
import { regularPolytope, type Operator, type Task, type Vec2 } from "./stl";

export const AGENTS = [1, 2, 3, 4, 5, 6];
export const LEADER = 1;

export interface TreeOption {
  id: string;
  label: string;
  tree: Tree;
}

export const TREES: TreeOption[] = [
  { id: "branching", label: "Branching tree", tree: { nodes: AGENTS, edges: [[1, 2], [1, 3], [2, 4], [2, 5], [3, 6]] } },
  { id: "chain", label: "Chain", tree: { nodes: AGENTS, edges: [[1, 2], [2, 3], [3, 4], [4, 5], [5, 6]] } },
  { id: "star", label: "Star around the leader", tree: { nodes: AGENTS, edges: [[1, 2], [1, 3], [1, 4], [1, 5], [1, 6]] } },
];

export interface FormationOption {
  id: string;
  label: string;
  description: string;
  tasks: Task[];
  /** Mission length in seconds. */
  duration: number;
}

const SHAPE = regularPolytope(5, 0.7, Math.PI / 2);
const WIDE = regularPolytope(5, 1.0, Math.PI / 2);

let nextId = 1;
const task = (source: number, target: number, center: Vec2, op: Operator, a: number, b: number, shape = SHAPE): Task => ({
  id: nextId++,
  source,
  target,
  shape,
  center,
  scale: 1,
  op,
  interval: { a, b },
});

/** Tasks relative to the leader for every follower: "be at offset d from the leader" always in [a, b]. */
const leaderFormation = (offsets: Record<number, Vec2>, a: number, b: number) =>
  Object.entries(offsets).map(([k, d]) => task(LEADER, Number(k), d, "G", a, b));

export const FORMATIONS: FormationOption[] = [
  {
    id: "wedge",
    label: "Wedge",
    description: "Every follower holds an offset from the leader, always between 8 s and 14 s.",
    tasks: leaderFormation({ 2: [-2, 1.6], 3: [-2, -1.6], 4: [-4, 3.2], 5: [-4, -3.2], 6: [-4, 0] }, 8, 14),
    duration: 14,
  },
  {
    id: "line",
    label: "Line abreast",
    description: "The team lines up beside the leader, always between 8 s and 14 s.",
    tasks: leaderFormation({ 2: [0, 2], 3: [0, -2], 4: [0, 4], 5: [0, -4], 6: [0, 6] }, 8, 14),
    duration: 14,
  },
  {
    id: "ring",
    label: "Ring",
    description: "Each rover keeps an offset from the next one around a ring, so most tasks couple non-neighbours whatever the tree.",
    tasks: (() => {
      const R = 3;
      const pos = AGENTS.map((_, k) => [R * Math.cos((2 * Math.PI * k) / 6), R * Math.sin((2 * Math.PI * k) / 6)] as Vec2);
      return AGENTS.map((i, k) => {
        const j = AGENTS[(k + 1) % 6];
        const d: Vec2 = [pos[(k + 1) % 6][0] - pos[k][0], pos[(k + 1) % 6][1] - pos[k][1]];
        return task(i, j, d, "G", 8, 14);
      });
    })(),
    duration: 14,
  },
  {
    id: "scout",
    label: "Scout and regroup",
    description: "Rover 6 must eventually reach a lookout 7 m ahead of the leader between 4 s and 8 s, then the wedge forms from 12 s to 18 s.",
    tasks: [
      task(LEADER, 6, [7, 2.5], "F", 4, 8, WIDE),
      ...leaderFormation({ 2: [-2, 1.6], 3: [-2, -1.6], 4: [-4, 3.2], 5: [-4, -3.2], 6: [-4, 0] }, 12, 18),
    ],
    duration: 18,
  },
];

export const ARENA = { width: 22, height: 13 };

/** Initial rover positions, spread over the arena. */
export const START_POSITIONS: Record<number, Vec2> = {
  1: [1, 0],
  2: [-6, 4],
  3: [6, -4.5],
  4: [-8, -3],
  5: [7, 3.5],
  6: [-2, -5],
};
