/**
 * Geometry + path helpers for the hand-rolled charts.
 * No chart library involved: everything here is plain math on numbers.
 */

export interface ScaledPoint {
  x: number;
  y: number;
}

const round = (value: number): number => Math.round(value * 100) / 100;

/**
 * Maps raw values onto plot pixels. y grows downwards, so 0 sits on the
 * baseline and the largest value sits at the top.
 */
export function scalePoints(
  values: number[],
  plotWidth: number,
  plotHeight: number,
  maxValue: number
): ScaledPoint[] {
  if (values.length === 0) return [];

  const safeMax = maxValue > 0 ? maxValue : 1;
  const step = values.length > 1 ? plotWidth / (values.length - 1) : 0;

  return values.map((value, index) => ({
    x: values.length > 1 ? index * step : plotWidth / 2,
    y: plotHeight - (Math.max(value, 0) / safeMax) * plotHeight,
  }));
}

/**
 * Monotone cubic interpolation (Fritsch-Carlson). Smooth like a spline but
 * it never overshoots, so a zero month reads as a clean dip on the axis
 * instead of a curve that dives below it.
 */
export function buildMonotonePath(points: ScaledPoint[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${round(points[0].x)} ${round(points[0].y)}`;

  const count = points.length;
  const dx: number[] = [];
  const slope: number[] = [];

  for (let i = 0; i < count - 1; i++) {
    dx[i] = points[i + 1].x - points[i].x;
    slope[i] = dx[i] === 0 ? 0 : (points[i + 1].y - points[i].y) / dx[i];
  }

  const tangent: number[] = new Array(count).fill(0);
  tangent[0] = slope[0];
  tangent[count - 1] = slope[count - 2];

  for (let i = 1; i < count - 1; i++) {
    tangent[i] =
      slope[i - 1] * slope[i] <= 0
        ? 0
        : (slope[i - 1] + slope[i]) / 2;
  }

  for (let i = 0; i < count - 1; i++) {
    if (slope[i] === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      continue;
    }

    const a = tangent[i] / slope[i];
    const b = tangent[i + 1] / slope[i];
    const sum = a * a + b * b;

    if (sum > 9) {
      const tau = 3 / Math.sqrt(sum);
      tangent[i] = tau * a * slope[i];
      tangent[i + 1] = tau * b * slope[i];
    }
  }

  let path = `M ${round(points[0].x)} ${round(points[0].y)}`;

  for (let i = 0; i < count - 1; i++) {
    const third = dx[i] / 3;
    const c1x = points[i].x + third;
    const c1y = points[i].y + tangent[i] * third;
    const c2x = points[i + 1].x - third;
    const c2y = points[i + 1].y - tangent[i + 1] * third;

    path += ` C ${round(c1x)} ${round(c1y)}, ${round(c2x)} ${round(c2y)}, ${round(points[i + 1].x)} ${round(points[i + 1].y)}`;
  }

  return path;
}

/** Closes the line path down to the baseline so it can be filled. */
export function buildAreaPath(
  linePath: string,
  points: ScaledPoint[],
  baselineY: number
): string {
  if (!linePath || points.length === 0) return "";

  const first = points[0];
  const last = points[points.length - 1];

  return `${linePath} L ${round(last.x)} ${round(baselineY)} L ${round(first.x)} ${round(baselineY)} Z`;
}

/**
 * Round, human friendly axis steps: 0, 250, 500 ... instead of 0, 237, 474.
 */
export function niceTicks(maxValue: number, count = 4): number[] {
  if (!Number.isFinite(maxValue) || maxValue <= 0) return [0, 1];

  const rawStep = maxValue / Math.max(count, 1);
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;

  let stepMultiplier = 10;
  if (normalized <= 1) stepMultiplier = 1;
  else if (normalized <= 2) stepMultiplier = 2;
  else if (normalized <= 2.5) stepMultiplier = 2.5;
  else if (normalized <= 5) stepMultiplier = 5;

  const step = stepMultiplier * magnitude;
  const niceMax = Math.ceil(maxValue / step) * step;
  const steps = Math.max(1, Math.round(niceMax / step));

  return Array.from({ length: steps + 1 }, (_, index) =>
    Number((index * step).toFixed(4))
  );
}

/**
 * How many x labels to skip so they never overlap on narrow screens.
 */
export function labelStride(
  count: number,
  plotWidth: number,
  minLabelWidth = 34
): number {
  if (count <= 1) return 1;

  const maxLabels = Math.max(2, Math.floor(plotWidth / minLabelWidth));
  return Math.max(1, Math.ceil(count / maxLabels));
}

