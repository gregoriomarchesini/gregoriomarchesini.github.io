// Runs the C++ module off the main thread, so the page stays responsive.
//   { kind: 'solve', scenario, map, speed, seed, timeLimit, iterationScale, treeSegments }
//       the whole search: formula -> orderings -> timing -> funnels -> plan;
//       posts { id, log } per attempt, then { id, doc } (doc.plan is the plan)
//   { kind: 'plan', doc, map, seed, overrides, treeSegments }
//       one planner run on funnels already built; posts { id, result }
importScripts('kpiece_wasm.js');
const ready = createKpiece();
onmessage = async (e) => {
  const m = e.data;
  try {
    const kp = await ready;
    const t0 = performance.now();
    if (m.kind === 'solve') {
      const text = kp.solve(JSON.stringify(m.scenario), JSON.stringify(m.map), m.speed, m.seed,
                            m.timeLimit, m.iterationScale ?? 1, m.treeSegments, (line) => postMessage({ id: m.id, log: line }));
      const doc = JSON.parse(text);
      if (doc.error) { postMessage({ id: m.id, error: doc.error }); return; }
      doc.plan.call_ms = doc.plan.search_ms + doc.plan.smooth_ms;
      postMessage({ id: m.id, doc, call_ms: performance.now() - t0 });
    } else {
      const text = kp.plan(JSON.stringify(m.doc.scenario), JSON.stringify(m.map),
                           JSON.stringify(m.doc.barriers), m.seed, m.overrides.join('\n'), m.treeSegments);
      const result = JSON.parse(text);
      result.call_ms = performance.now() - t0;
      postMessage({ id: m.id, result });
    }
  } catch (err) {
    postMessage({ id: m.id, error: String(err) });
  }
};
