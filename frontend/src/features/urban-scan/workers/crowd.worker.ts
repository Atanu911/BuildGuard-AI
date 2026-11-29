/**
 * Crowd Simulation Web Worker
 * Runs in building-local centered coords: x in [-w/2, w/2], y in [-d/2, d/2].
 * Message in:  { type: 'INIT', agents, bounds: { w, d }, exits, evacuating, floors }
 *              { type: 'TICK' }
 *              { type: 'EVACUATE', exits }
 *              { type: 'RESUME' }
 * Message out: { type: 'POSITIONS', positions: { id, x, y, floor }[] }
 */

interface AgentState {
  id: number;
  floor: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  reached: boolean;
}

interface Bounds {
  w: number;
  d: number;
}

interface ExitPos {
  x: number;
  y: number;
  floor: number;
}

let agents: AgentState[] = [];
let bounds: Bounds = { w: 18, d: 14 };
let exits: ExitPos[] = [];
let evacuating = false;

function rand(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function assignNewTarget(a: AgentState) {
  const hw = Math.max(1, bounds.w / 2 - 0.6);
  const hd = Math.max(1, bounds.d / 2 - 0.6);

  if (evacuating && exits.length > 0) {
    // Pick nearest exit (preferring matching floor or ground exits)
    let best = exits[0];
    let bestDist = Infinity;
    for (const ex of exits) {
      const floorPenalty = ex.floor === a.floor ? 0 : 8;
      const dist = Math.hypot(ex.x - a.x, ex.y - a.y) + floorPenalty;
      if (dist < bestDist) {
        bestDist = dist;
        best = ex;
      }
    }
    a.targetX = best.x;
    a.targetY = best.y;
  } else {
    a.targetX = rand(-hw, hw);
    a.targetY = rand(-hd, hd);
  }
}

self.onmessage = (e: MessageEvent) => {
  const { type } = e.data;

  if (type === 'INIT') {
    bounds = e.data.bounds ?? { w: 18, d: 14 };
    exits = e.data.exits ?? [];
    evacuating = Boolean(e.data.evacuating);
    const count: number = Math.max(1, Number(e.data.agents ?? 10));
    const floors: number = Math.max(1, Number(e.data.floors ?? 1));

    const hw = Math.max(1, bounds.w / 2 - 0.6);
    const hd = Math.max(1, bounds.d / 2 - 0.6);

    agents = Array.from({ length: count }, (_, i) => {
      const floor = i % floors;
      const a: AgentState = {
        id: i,
        floor,
        x: rand(-hw, hw),
        y: rand(-hd, hd),
        targetX: 0,
        targetY: 0,
        reached: false,
      };
      assignNewTarget(a);
      return a;
    });

    self.postMessage({
      type: 'POSITIONS',
      positions: agents.map((a) => ({ x: a.x, y: a.y, floor: a.floor })),
    });
  }

  if (type === 'EVACUATE') {
    exits = e.data.exits ?? exits;
    evacuating = true;
    for (const a of agents) {
      a.reached = false;
      assignNewTarget(a);
    }
  }

  if (type === 'RESUME') {
    evacuating = false;
    for (const a of agents) {
      a.reached = false;
      assignNewTarget(a);
    }
  }

  if (type === 'TICK') {
    const dt = 1 / 30;
    const speed = evacuating ? 3.2 : 1.5;
    const hw = Math.max(1, bounds.w / 2 - 0.3);
    const hd = Math.max(1, bounds.d / 2 - 0.3);

    for (const a of agents) {
      if (a.reached) continue;
      const dx = a.targetX - a.x;
      const dy = a.targetY - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.35) {
        if (evacuating) {
          a.reached = true;
          continue;
        }
        assignNewTarget(a);
        continue;
      }
      const step = Math.min(dist, speed * dt);
      a.x += (dx / dist) * step;
      a.y += (dy / dist) * step;
      a.x = Math.max(-hw, Math.min(hw, a.x));
      a.y = Math.max(-hd, Math.min(hd, a.y));
    }

    self.postMessage({
      type: 'POSITIONS',
      positions: agents.map((a) => ({ x: a.x, y: a.y, floor: a.floor })),
    });
  }
};
