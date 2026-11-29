/**
 * Evacuation Web Worker — Grid A* pathfinding
 * Centered world coords: [-width*cellSize/2, +width*cellSize/2] x [-height*cellSize/2, +height*cellSize/2].
 * Message in:  { type: 'RUN', grid?: Uint8Array, width, height, cellSize, agents, exits, floors }
 * Message out: { type: 'RESULT', paths, timeSeconds, exitsUsed }
 */

interface Vec2 {
  x: number;
  y: number;
}
interface AgentIn {
  id: number;
  x: number;
  y: number;
  floor: number;
}
interface ExitIn {
  x: number;
  y: number;
  floor: number;
}

interface RunMsg {
  type: 'RUN';
  grid?: Uint8Array;
  width: number;
  height: number;
  cellSize: number;
  agents: AgentIn[];
  exits: ExitIn[];
  floors?: number;
}

function heuristic(a: Vec2, b: Vec2) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function astar(
  grid: Uint8Array,
  width: number,
  height: number,
  start: Vec2,
  goal: Vec2
): Vec2[] {
  const key = (p: Vec2) => p.y * width + p.x;
  const inBounds = (p: Vec2) => p.x >= 0 && p.y >= 0 && p.x < width && p.y < height;
  const isWall = (p: Vec2) => grid[key(p)] !== 0;

  const open = new Map<number, { p: Vec2; g: number; f: number }>();
  const cameFrom = new Map<number, number>();
  const closed = new Set<number>();

  const startK = key(start);
  const goalK = key(goal);
  open.set(startK, { p: start, g: 0, f: heuristic(start, goal) });

  const DIRS: Vec2[] = [
    { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 },
    { x: 1, y: 1 }, { x: -1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: -1 },
  ];

  for (let iter = 0; iter < 6000; iter++) {
    if (open.size === 0) break;

    let bestK = -1;
    let bestF = Infinity;
    for (const [k, node] of open) {
      if (node.f < bestF) {
        bestF = node.f;
        bestK = k;
      }
    }
    if (bestK === -1) break;

    const current = open.get(bestK)!;
    if (bestK === goalK) {
      const path: Vec2[] = [];
      let trace: number | undefined = bestK;
      let guard = 0;
      while (trace !== undefined && guard < 1000) {
        const y = Math.floor(trace / width);
        const x = trace % width;
        path.unshift({ x, y });
        trace = cameFrom.get(trace);
        guard++;
      }
      return path;
    }

    open.delete(bestK);
    closed.add(bestK);

    for (const d of DIRS) {
      const np = { x: current.p.x + d.x, y: current.p.y + d.y };
      if (!inBounds(np) || isWall(np)) continue;
      const nk = key(np);
      if (closed.has(nk)) continue;
      const stepCost = d.x !== 0 && d.y !== 0 ? 1.414 : 1;
      const g = current.g + stepCost;
      const existing = open.get(nk);
      if (!existing || g < existing.g) {
        cameFrom.set(nk, bestK);
        open.set(nk, { p: np, g, f: g + heuristic(np, goal) });
      }
    }
  }

  return [start, goal];
}

self.onmessage = (e: MessageEvent<RunMsg>) => {
  const { width, height, cellSize, agents, exits, floors = 1 } = e.data;
  if (!exits || exits.length === 0) {
    self.postMessage({ type: 'RESULT', paths: [], timeSeconds: 0, exitsUsed: 0 });
    return;
  }

  const grid = e.data.grid ?? new Uint8Array(width * height);
  const halfW = (width * cellSize) / 2;
  const halfH = (height * cellSize) / 2;

  const toGrid = (wx: number, wy: number): Vec2 => ({
    x: Math.max(0, Math.min(width - 1, Math.floor((wx + halfW) / cellSize))),
    y: Math.max(0, Math.min(height - 1, Math.floor((wy + halfH) / cellSize))),
  });
  const toWorld = (gp: Vec2): [number, number] => [
    gp.x * cellSize - halfW + cellSize / 2,
    gp.y * cellSize - halfH + cellSize / 2,
  ];

  const paths: { agentId: number; path: [number, number][]; floor: number }[] = [];
  const usedExitIds = new Set<number>();
  let maxDistM = 0;

  for (const agent of agents) {
    const start = toGrid(agent.x, agent.y);

    let bestIdx = 0;
    let bestDist = Infinity;
    exits.forEach((ex, idx) => {
      const d = Math.hypot(ex.x - agent.x, ex.y - agent.y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    usedExitIds.add(bestIdx);

    const bestExit = exits[bestIdx];
    const goal = toGrid(bestExit.x, bestExit.y);
    const cellPath = astar(grid, width, height, start, goal);
    const worldPath = cellPath.map(toWorld);

    let pathDist = 0;
    for (let i = 1; i < worldPath.length; i++) {
      pathDist += Math.hypot(
        worldPath[i][0] - worldPath[i - 1][0],
        worldPath[i][1] - worldPath[i - 1][1]
      );
    }
    const stairDist = agent.floor * 8;
    maxDistM = Math.max(maxDistM, pathDist + stairDist);

    paths.push({ agentId: agent.id, path: worldPath, floor: agent.floor });
  }

  const WALK_SPEED = 1.2;
  const queuePenalty = (agents.length / Math.max(1, usedExitIds.size)) / 1.3;
  const stairPenalty = Math.max(0, floors - 1) * 10;
  const timeSeconds = Math.round(maxDistM / WALK_SPEED + queuePenalty + stairPenalty);

  self.postMessage({
    type: 'RESULT',
    paths,
    timeSeconds,
    exitsUsed: usedExitIds.size,
  });
};
