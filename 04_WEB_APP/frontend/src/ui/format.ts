export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function fmtNumber(value: unknown, digits = 3): string {
  if (!isFiniteNumber(value)) return "—";
  const abs = Math.abs(value);
  if (abs !== 0 && (abs < 0.001 || abs >= 1_000_000)) {
    return value.toExponential(3);
  }
  if (abs >= 1000) {
    return value.toLocaleString("en-US", {
      maximumFractionDigits: digits,
      minimumFractionDigits: 0,
    });
  }
  return value.toLocaleString("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });
}

export function fmtWithUnit(value: unknown, unit?: string | null, digits = 3): string {
  if (!isFiniteNumber(value)) return "—";
  const formatted = fmtNumber(value, digits);
  return unit ? `${formatted} ${unit}` : formatted;
}

export function fmtPercent(value: unknown, digits = 4): string {
  if (!isFiniteNumber(value)) return "—";
  return `${fmtNumber(value, digits)}%`;
}

export function fmtBytes(bytes: unknown): string {
  if (!isFiniteNumber(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(value >= 10 ? 1 : 2)} ${units[index]}`;
}

export function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function fmtTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function fmtDuration(seconds: unknown): string {
  if (!isFiniteNumber(seconds) || seconds < 0) return "—";
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)} s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins} min ${secs} s`;
}

export function ifcTypeLabel(type: string | null | undefined): string {
  if (!type) return "—";
  const stripped = type.replace(/^Ifc/, "");
  return stripped
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .trim();
}

export function humanizeKey(key: string): string {
  return key
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (char) => char.toUpperCase());
}

export function plural(count: number, singular: string, pluralForm?: string): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : pluralForm ?? `${singular}s`}`;
}

export function statusTone(status: string | null | undefined): string {
  switch ((status ?? "").toLowerCase()) {
    case "completed":
    case "ok":
    case "validated":
    case "available":
    case "calculated":
      return "good";
    case "running":
    case "executing":
    case "queued":
    case "preparing":
    case "processing":
    case "finalizing":
      return "active";
    case "failed":
    case "error":
    case "unavailable":
      return "bad";
    case "experimental":
    case "warning":
    case "not_recorded":
      return "warn";
    default:
      return "neutral";
  }
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
