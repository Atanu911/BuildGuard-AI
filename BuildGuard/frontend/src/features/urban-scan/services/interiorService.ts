/**
 * Interior Service — BSP (Binary Space Partition) procedural room generator
 * Deterministic: same seed always produces same layout.
 * [ESTIMATE] — AI-inferred layout, NOT a surveyed plan.
 */

import type { FloorLayout, Room } from '../types/urban.types';

interface Rect { x: number; y: number; w: number; h: number }

/** Seeded pseudo-random (xorshift32) */
function makeRng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >> 17; s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

const MIN_ROOM_W = 2.5;
const MIN_ROOM_H = 2.5;
const CORRIDOR_W = 1.2;
const STAIR_W = 2.5;
const STAIR_H = 3.5;

const ROOM_LABELS = [
  'Living', 'Bedroom', 'Office', 'Study', 'Kitchen',
  'Meeting', 'Lounge', 'Storage', 'Lab', 'Server Room',
];

/** Generate BSP floor layout for a rectangular bounding box */
function bspSplit(rect: Rect, depth: number, rng: () => number, rooms: Rect[]): void {
  if (depth === 0 || rect.w < MIN_ROOM_W * 2 + CORRIDOR_W || rect.h < MIN_ROOM_H * 2 + CORRIDOR_W) {
    rooms.push(rect);
    return;
  }
  const splitHoriz = rect.h > rect.w ? true : rect.w > rect.h ? false : rng() > 0.5;

  if (splitHoriz) {
    const split = rect.h * (0.4 + rng() * 0.2);
    bspSplit({ x: rect.x, y: rect.y, w: rect.w, h: split - CORRIDOR_W / 2 }, depth - 1, rng, rooms);
    bspSplit({ x: rect.x, y: rect.y + split + CORRIDOR_W / 2, w: rect.w, h: rect.h - split - CORRIDOR_W / 2 }, depth - 1, rng, rooms);
  } else {
    const split = rect.w * (0.4 + rng() * 0.2);
    bspSplit({ x: rect.x, y: rect.y, w: split - CORRIDOR_W / 2, h: rect.h }, depth - 1, rng, rooms);
    bspSplit({ x: rect.x + split + CORRIDOR_W / 2, y: rect.y, w: rect.w - split - CORRIDOR_W / 2, h: rect.h }, depth - 1, rng, rooms);
  }
}

export function generateFloorLayout(
  floorIndex: number,
  bounds: { w: number; h: number },
  seed: number
): FloorLayout {
  const rng = makeRng(seed * 1000 + floorIndex * 7919);
  const root: Rect = { x: 1, y: 1, w: bounds.w - 2, h: bounds.h - 2 };
  const rawRooms: Rect[] = [];

  // Depth 3 → roughly 4–8 rooms
  bspSplit(root, 3, rng, rawRooms);

  // Label rooms
  const usedLabels: string[] = [];
  const rooms: Room[] = rawRooms.map((r, i) => {
    let label = ROOM_LABELS[Math.floor(rng() * ROOM_LABELS.length)];
    // Ensure some variety
    if (usedLabels.filter((l) => l === label).length >= 2)
      label = ROOM_LABELS[i % ROOM_LABELS.length];
    usedLabels.push(label);
    return {
      id: `r${floorIndex}-${i}`,
      label,
      x: r.x, y: r.y, w: r.w, h: r.h,
      area_m2: Math.round(r.w * r.h * 10) / 10,
      type: 'room',
    };
  });

  // Add stair core (bottom-right area)
  const stairX = bounds.w - STAIR_W - 1;
  const stairY = bounds.h * 0.3;
  rooms.push({
    id: `stairs-${floorIndex}`,
    label: 'STAIRS',
    x: stairX, y: stairY, w: STAIR_W, h: STAIR_H,
    area_m2: STAIR_W * STAIR_H,
    type: 'stairs',
  });

  // Add entrance on ground floor
  if (floorIndex === 0) {
    rooms.push({
      id: 'entrance-0',
      label: 'ENTRANCE',
      x: bounds.w / 2 - 1.5, y: bounds.h - 2,
      w: 3, h: 2,
      area_m2: 6,
      type: 'entrance',
    });
  }

  // Simple doors: one per room wall (south-facing when possible)
  const doors = rooms
    .filter((r) => r.type === 'room')
    .map((r) => ({
      x: r.x + r.w / 2,
      y: r.y + r.h,
      wall: 's' as const,
      roomId: r.id,
    }));

  const floorLabels = ['GND', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9'];

  return {
    floorIndex,
    label: floorLabels[floorIndex] ?? `L${floorIndex}`,
    rooms,
    doors,
    stairs: { x: stairX, y: stairY, w: STAIR_W, h: STAIR_H },
  };
}

/** Generate layouts for all floors of a building */
export function generateBuildingLayouts(
  floors: number,
  footprintBoundsM: { w: number; h: number },
  seed: number
): FloorLayout[] {
  return Array.from({ length: floors }, (_, i) =>
    generateFloorLayout(i, footprintBoundsM, seed)
  );
}
