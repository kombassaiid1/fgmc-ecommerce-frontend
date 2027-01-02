/** The outline and the motion of the liquid tab bar. No React here. */

export const HEIGHT = 190;
export const BAR_HALF = 31;
export const BAR_Y = HEIGHT - 10 - BAR_HALF;
export const BAR_INSET = 14;
const RADIUS = 23;
const CORNER = 27;
/** How far two shapes reach for each other. */
const GOO = 14;
/** The gap at which the neck of a rising drop snaps. */
const SNAP = 46;
const CELL = 3;

/*
 * The motion is the one of the reference animation, measured on each of its frames (30 per second).
 * Every list is [frame, value].
 */
type Track = [number, number][];
const FPS = 30;
const DURATION = 30;
/** Height of the drop's center above the middle of the bar. */
const JUMP: Track = [[0, 0], [1, 37], [2, 62], [3, 78], [4, 91], [5, 99], [6, 104], [7, 106], [8, 107], [9, 106], [10, 102], [11, 95], [12, 85], [13, 71], [14, 54], [15, 36], [16, 19], [17, 6], [18, 0]];
/** What is left of the neck on the bar after it snaps, then the ripple after the landing. */
const TOP_WAVE: Track = [[5, 0], [6, 15], [7, 13], [8, 8], [9, 0], [15, 0], [17, 8], [19, -2], [21, 0], [23, 5], [25, 7], [27, 3], [30, 0]];
const BOTTOM_WAVE: Track = [[0, 0], [9, 2], [15, 3], [17, 1], [19, 9], [20, 10], [22, 6], [24, 2], [27, -1], [30, 0]];
/** The bar gets shorter while part of it is away, and spreads when it comes back. */
const SQUEEZE: Track = [[0, 0], [2, 6], [5, 12], [8, 14], [15, 13], [17, 6], [19, -5], [22, -3], [25, 2], [30, 0]];
const ICON_SCALE: Track = [[0, 1], [2, 1.22], [4, 1.28], [15, 1.24], [17, 1], [19, 0.72], [21, 0.72], [23, 0.98], [25, 1.07], [28, 1]];

function at(track: Track, frame: number): number {
  if (frame <= track[0][0]) return track[0][1];
  for (let i = 1; i < track.length; i++) {
    const [end, to] = track[i];
    if (frame > end) continue;
    const [start, from] = track[i - 1];
    return from + ((to - from) * (frame - start)) / (end - start);
  }
  return track[track.length - 1][1];
}

/** One tab at one instant of its jump. */
export type Pose = { y: number; rising: boolean; top: number; bottom: number; squeeze: number; scale: number };

export const REST: Pose = { y: 0, rising: false, top: 0, bottom: 0, squeeze: 0, scale: 1 };

/** Null once the jump, ripples included, is over. */
export function jumpPose(seconds: number): Pose | null {
  const frame = seconds * FPS;
  if (frame >= DURATION) return null;
  return { y: at(JUMP, frame), rising: frame < 8, top: at(TOP_WAVE, frame), bottom: at(BOTTOM_WAVE, frame), squeeze: at(SQUEEZE, frame), scale: at(ICON_SCALE, frame) };
}

/** The frame of a launch at which the neck has snapped and the drop leaves the bar for good. */
export const SNAP_FRAME = 6;
/** The top of the jump, where a drop coming back down takes over again. */
export const PEAK_FRAME = 8;
export const SNAP_HEIGHT = at(JUMP, SNAP_FRAME);
export const PEAK_HEIGHT = at(JUMP, PEAK_FRAME);
export const FRAME_MS = 1000 / FPS;

/** A jump whose drop does not come back: only the bar keeps moving once the neck has snapped. */
export function launchPose(seconds: number): Pose | null {
  const pose = jumpPose(seconds);
  return pose && seconds * FPS >= SNAP_FRAME ? { ...pose, y: 0, scale: 1 } : pose;
}

function smoothMin(a: number, b: number): number {
  const h = Math.max(GOO - Math.abs(a - b), 0) / GOO;
  return Math.min(a, b) - (h * h * GOO) / 4;
}

/** Signed distance to the liquid: negative inside. */
function field(x: number, y: number, width: number, squeeze: number, poses: (Pose | null)[], centers: number[]): number {
  let wave = 0;
  for (let i = 0; i < poses.length; i++) {
    const pose = poses[i];
    if (pose) wave += (y < BAR_Y ? pose.top : pose.bottom) * Math.exp(-((x - centers[i]) ** 2) / 900);
  }
  const halfWidth = width / 2 - BAR_INSET - squeeze;
  const qx = Math.abs(x - width / 2) - (halfWidth - CORNER);
  const qy = Math.abs(y - BAR_Y) - (BAR_HALF - CORNER);
  let distance = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - CORNER - wave;

  for (let i = 0; i < poses.length; i++) {
    const pose = poses[i];
    if (!pose || pose.y <= 1) continue;
    const dx = Math.abs(x - centers[i]);
    const centerY = BAR_Y - pose.y;
    distance = smoothMin(distance, Math.hypot(x - centers[i], y - centerY) - RADIUS);

    // The neck: wide where it leaves the bar and where it holds the drop, thinner in between until it snaps.
    const barTop = BAR_Y - BAR_HALF;
    const gap = barTop - (centerY + RADIUS);
    if (!pose.rising || gap >= SNAP || centerY >= barTop) continue;
    const waist = 17 * (1 - Math.max(gap, 0) / SNAP) ** 0.6;
    const along = Math.min(1, Math.max(0, (y - centerY) / (barTop + 6 - centerY)));
    const end = along < 0.5 ? 19 : 23;
    const halfNeck = waist + (end - waist) * (2 * along - 1) ** 2;
    distance = smoothMin(distance, Math.max(dx - halfNeck, centerY - y, y - (barTop + 8)));
  }
  return distance;
}

// Marching squares: corners 1 top left, 2 top right, 4 bottom right, 8 bottom left; edges 0 top, 1 right, 2 bottom, 3 left.
const SEGMENTS: number[][] = [[], [3, 0], [0, 1], [3, 1], [1, 2], [3, 0, 1, 2], [0, 2], [3, 2], [2, 3], [2, 0], [0, 1, 2, 3], [2, 1], [1, 3], [1, 0], [0, 3], []];

/** The outline of the liquid as an SVG path. */
export function liquidPath(width: number, poses: (Pose | null)[], centers: number[]): string {
  const cols = Math.ceil(width / CELL) + 1;
  const rows = Math.ceil(HEIGHT / CELL) + 1;
  const values = new Float32Array(cols * rows);
  const squeeze = poses.reduce((most, pose) => (pose && Math.abs(pose.squeeze) > Math.abs(most) ? pose.squeeze : most), 0);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) values[j * cols + i] = field(i * CELL, j * CELL, width, squeeze, poses, centers);

  const next = new Map<number, number>();
  const points = new Map<number, [number, number]>();
  const edge = (i: number, j: number, side: number): number => {
    const x = side === 1 ? i + 1 : i;
    const y = side === 2 ? j + 1 : j;
    const vertical = side === 1 || side === 3;
    const id = (y * cols + x) * 2 + (vertical ? 1 : 0);
    if (!points.has(id)) {
      const a = values[y * cols + x];
      const b = values[vertical ? (y + 1) * cols + x : y * cols + x + 1];
      const t = a / (a - b);
      points.set(id, [(x + (vertical ? 0 : t)) * CELL, (y + (vertical ? t : 0)) * CELL]);
    }
    return id;
  };

  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const at = j * cols + i;
      const code = (values[at] < 0 ? 1 : 0) | (values[at + 1] < 0 ? 2 : 0) | (values[at + cols + 1] < 0 ? 4 : 0) | (values[at + cols] < 0 ? 8 : 0);
      const segments = SEGMENTS[code];
      for (let s = 0; s < segments.length; s += 2) next.set(edge(i, j, segments[s]), edge(i, j, segments[s + 1]));
    }
  }

  let path = "";
  const middle = (a: number, b: number) => {
    const [ax, ay] = points.get(a)!;
    const [bx, by] = points.get(b)!;
    return `${((ax + bx) / 2).toFixed(1)} ${((ay + by) / 2).toFixed(1)}`;
  };
  for (const start of next.keys()) {
    if (!next.has(start)) continue;
    const loop = [start];
    for (let id = next.get(start)!; id !== start && next.has(id); id = next.get(id)!) loop.push(id);
    loop.forEach((id) => next.delete(id));
    // Curves through the middle of each side, so the grid does not show.
    path += `M${middle(loop[loop.length - 1], loop[0])}`;
    loop.forEach((id, index) => {
      const [x, y] = points.get(id)!;
      path += `Q${x.toFixed(1)} ${y.toFixed(1)} ${middle(id, loop[(index + 1) % loop.length])}`;
    });
    path += "Z";
  }
  return path;
}
