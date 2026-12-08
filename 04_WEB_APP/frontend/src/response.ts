// Derives the 3D "sway + colour" scene from a results payload.
//
// IMPORTANT SCOPE: the validated benchmark records nodal displacements only.
// There is no element-level stress/damage output and no IFC element mapping,
// so colours are a STOREY-LEVEL PROXY assigned to every member of a storey.
// They are not element-level finite-element demands and must not be read as
// such.
import type { ResultsPayload } from "./types";

export type ResponseMetric = "drift" | "displacement" | "acceleration";

export interface ResponseClass {
  upTo: number;
  color: string;
  label: string;
}

export interface ResponseLevel {
  index: number;
  name: string;
  /** Instantaneous metric value at each sample (already in display units). */
  values: number[];
  /** Signed lateral displacement in METRES at each sample (sway animation). */
  sway: number[];
}

export interface ResponseScene {
  metric: ResponseMetric;
  title: string;
  unit: string;
  time: number[];
  levels: ResponseLevel[];
  classes: ResponseClass[];
  peak: { value: number; level: number; time: number } | null;
  note: string;
}

const RAMP = ["#fde047", "#fbbf24", "#fb923c", "#f97316", "#ef4444", "#b91c1c"];

const DRIFT_CLASSES: ResponseClass[] = [
  { upTo: 0.5, color: RAMP[0], label: "≤ 0.5 %  (negligible)" },
  { upTo: 1.0, color: RAMP[1], label: "0.5 – 1.0 %  (minor)" },
  { upTo: 1.5, color: RAMP[2], label: "1.0 – 1.5 %  (moderate)" },
  { upTo: 2.0, color: RAMP[3], label: "1.5 – 2.0 %  (significant)" },
  { upTo: Infinity, color: RAMP[4], label: "> 2.0 %  (severe)" },
];

const DISP_CLASSES: ResponseClass[] = [
  { upTo: 25, color: RAMP[0], label: "≤ 25 mm" },
  { upTo: 50, color: RAMP[1], label: "25 – 50 mm" },
  { upTo: 100, color: RAMP[2], label: "50 – 100 mm" },
  { upTo: 150, color: RAMP[3], label: "100 – 150 mm" },
  { upTo: Infinity, color: RAMP[4], label: "> 150 mm" },
];

const G = 9806.65; // mm/s²

const ACC_CLASSES: ResponseClass[] = [
  { upTo: 0.5 * G, color: RAMP[0], label: "≤ 0.5 g" },
  { upTo: 1.0 * G, color: RAMP[1], label: "0.5 – 1.0 g" },
  { upTo: 1.5 * G, color: RAMP[2], label: "1.0 – 1.5 g" },
  { upTo: 2.0 * G, color: RAMP[3], label: "1.5 – 2.0 g" },
  { upTo: Infinity, color: RAMP[4], label: "> 2.0 g" },
];

export function classColor(classes: ResponseClass[], value: number): string {
  const magnitude = Math.abs(value);
  for (const item of classes) {
    if (magnitude <= item.upTo) return item.color;
  }
  return classes[classes.length - 1].color;
}

export function classIndex(classes: ResponseClass[], value: number): number {
  const magnitude = Math.abs(value);
  for (let i = 0; i < classes.length; i += 1) {
    if (magnitude <= classes[i].upTo) return i;
  }
  return classes.length - 1;
}

function numericArray(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  return value.every((item) => typeof item === "number" && Number.isFinite(item))
    ? (value as number[])
    : null;
}

function sameLength(arrays: number[][]): number {
  return Math.min(...arrays.map((array) => array.length));
}

const STOREY_HEIGHT_M = 3.6576;

export function buildResponseScene(
  results: ResultsPayload,
  metric: ResponseMetric,
): { scene: ResponseScene | null; reason?: string } {
  if (results.mapping) {
    return {
      scene: null,
      reason:
        "This run is IFC-derived with material-group-level mapping only. Element colouring would be fabricated, so the 3D response view is disabled for it.",
    };
  }

  const histories = results.time_histories as Record<string, any>;
  const time = numericArray(histories?.time_s);
  if (!time) return { scene: null, reason: "This payload has no time axis to animate." };

  const nodes = histories?.nodes as Record<string, any> | undefined;
  const drift = histories?.storey_drift as Record<string, any> | undefined;
  if (!nodes || !drift) {
    return { scene: null, reason: "This payload has no nodal or storey series to animate." };
  }

  const order = ["9", "14", "19"].filter((id) => nodes[id]);
  if (order.length < 2) {
    return { scene: null, reason: "The payload does not contain the three benchmark levels." };
  }

  const driftSeries = [
    numericArray(drift.storey_1),
    numericArray(drift.storey_2),
    numericArray(drift.storey_3),
  ];

  // Sway: prefer the signed x displacement recorded per level. Older payloads
  // predate "ux_mm", so fall back to integrating the storey drift series.
  const swayByLevel: number[][] = [];
  const hasUx = order.every((id) => numericArray(nodes[id].ux_mm));
  if (hasUx) {
    for (const id of order) {
      swayByLevel.push(numericArray(nodes[id].ux_mm)!.map((value) => value / 1000));
    }
  } else if (driftSeries.every(Boolean)) {
    const u1 = driftSeries[0]!.map((value) => value * STOREY_HEIGHT_M);
    const u2 = u1.map((value, i) => value + driftSeries[1]![i] * STOREY_HEIGHT_M);
    const u3 = u2.map((value, i) => value + driftSeries[2]![i] * STOREY_HEIGHT_M);
    swayByLevel.push(u1, u2, u3);
  } else {
    return { scene: null, reason: "No signed displacement or drift series is available for the sway." };
  }

  let classes: ResponseClass[];
  let unit: string;
  let title: string;
  const valuesByLevel: number[][] = [];

  if (metric === "drift") {
    if (!driftSeries.every(Boolean)) {
      return { scene: null, reason: "Storey drift series are not present in this payload." };
    }
    classes = DRIFT_CLASSES;
    unit = "%";
    title = "Storey drift ratio";
    for (const series of driftSeries) {
      valuesByLevel.push(series!.map((value) => Math.abs(value) * 100));
    }
  } else if (metric === "displacement") {
    classes = DISP_CLASSES;
    unit = "mm";
    title = "Nodal displacement";
    for (const id of order) {
      const series = numericArray(nodes[id].displacement_mm);
      if (!series) return { scene: null, reason: `Node ${id} has no displacement series.` };
      valuesByLevel.push(series);
    }
  } else {
    classes = ACC_CLASSES;
    unit = "g";
    title = "Nodal acceleration";
    for (const id of order) {
      const series = numericArray(nodes[id].acceleration_mm_s2);
      if (!series) return { scene: null, reason: `Node ${id} has no acceleration series.` };
      valuesByLevel.push(series.map((value) => value / G));
    }
  }

  const length = sameLength([time, ...valuesByLevel, ...swayByLevel]);
  if (length === 0) return { scene: null, reason: "The response arrays are empty." };

  const levels: ResponseLevel[] = valuesByLevel.map((values, i) => ({
    index: i + 1,
    name: `Storey ${i + 1}`,
    values: values.slice(0, length),
    sway: swayByLevel[i].slice(0, length),
  }));

  let peak: ResponseScene["peak"] = null;
  for (const level of levels) {
    for (let i = 0; i < level.values.length; i += 1) {
      const value = level.values[i];
      if (!peak || Math.abs(value) > Math.abs(peak.value)) {
        peak = { value, level: level.index, time: time[i] };
      }
    }
  }

  return {
    scene: {
      metric,
      title,
      unit,
      time: time.slice(0, length),
      levels,
      classes,
      peak,
      note:
        "Storey-level proxy from the validated benchmark: every member of a storey shares its storey demand. Not element-level FE stress/damage, and not IFC element colouring.",
    },
  };
}
