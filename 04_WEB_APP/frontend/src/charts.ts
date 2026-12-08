// Dependency-free SVG charts sized for a dense engineering dashboard.

import { h } from "./ui/dom";
import { fmtNumber } from "./ui/format";

export interface ChartSeries {
  label: string;
  color: string;
  values: number[];
}

export interface LineChartOptions {
  title?: string;
  subtitle?: string;
  x: number[];
  series: ChartSeries[];
  yUnit?: string;
  xLabel?: string;
  yLabel?: string;
  height?: number;
  showPeak?: boolean;
  zeroLine?: boolean;
}

const CHART_WIDTH = 900;
let gradientCounter = 0;

function niceStep(span: number, targetTicks: number): number {
  if (!Number.isFinite(span) || span <= 0) return 1;
  const rough = span / Math.max(1, targetTicks);
  const magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
  const normalized = rough / magnitude;
  let nice = 1;
  if (normalized >= 7.5) nice = 10;
  else if (normalized >= 3.5) nice = 5;
  else if (normalized >= 1.5) nice = 2;
  return nice * magnitude;
}

function ticks(min: number, max: number, count: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0];
  if (min === max) return [min];
  const step = niceStep(max - min, count);
  const start = Math.ceil(min / step) * step;
  const result: number[] = [];
  for (let value = start; value <= max + step * 0.001; value += step) {
    result.push(Math.abs(value) < step * 1e-9 ? 0 : value);
    if (result.length > 40) break;
  }
  return result.length ? result : [min, max];
}

function extent(values: number[]): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    return [min - pad, max + pad];
  }
  return [min, max];
}

function pathFor(
  x: number[],
  y: number[],
  xScale: (value: number) => number,
  yScale: (value: number) => number,
): string {
  let path = "";
  let started = false;
  const length = Math.min(x.length, y.length);
  for (let index = 0; index < length; index += 1) {
    const xv = x[index];
    const yv = y[index];
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) {
      started = false;
      continue;
    }
    const command = started ? "L" : "M";
    path += `${command}${xScale(xv).toFixed(2)},${yScale(yv).toFixed(2)}`;
    started = true;
  }
  return path;
}

export function lineChart(opts: LineChartOptions): HTMLElement {
  const height = opts.height ?? 250;
  const margin = { top: 18, right: 22, bottom: 42, left: 68 };
  const width = CHART_WIDTH;
  const innerWidth = width - margin.left - margin.right;
  const innerHeight = height - margin.top - margin.bottom;

  const allValues = opts.series.flatMap((series) => series.values.filter(Number.isFinite));
  const [rawMin, rawMax] = extent(allValues);
  const pad = (rawMax - rawMin) * 0.08 || 0.1;
  let yMin = rawMin - pad;
  let yMax = rawMax + pad;
  if (opts.zeroLine) {
    yMin = Math.min(0, yMin);
    yMax = Math.max(0, yMax);
  }
  if (yMax === yMin) yMax = yMin + 1;

  const [rawXMin, rawXMax] = extent(opts.x);
  const xMin = rawXMin;
  const xMax = rawXMax === rawXMin ? rawXMin + 1 : rawXMax;
  const xScale = (value: number) => margin.left + ((value - xMin) / (xMax - xMin)) * innerWidth;
  const yScale = (value: number) => margin.top + (1 - (value - yMin) / (yMax - yMin)) * innerHeight;

  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("class", "chart-svg");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", opts.title ?? "Time history chart");

  const defs = document.createElementNS(svgNS, "defs");
  svg.appendChild(defs);

  const yTicks = ticks(yMin, yMax, 6);
  const xTicks = ticks(xMin, xMax, 7);

  for (const value of yTicks) {
    const y = yScale(value);
    const line = document.createElementNS(svgNS, "line");
    line.setAttribute("x1", String(margin.left));
    line.setAttribute("x2", String(width - margin.right));
    line.setAttribute("y1", y.toFixed(2));
    line.setAttribute("y2", y.toFixed(2));
    line.setAttribute("class", value === 0 ? "chart-grid zero" : "chart-grid");
    svg.appendChild(line);

    const label = document.createElementNS(svgNS, "text");
    label.setAttribute("x", String(margin.left - 10));
    label.setAttribute("y", (y + 4).toFixed(2));
    label.setAttribute("text-anchor", "end");
    label.setAttribute("class", "chart-axis-label");
    label.textContent = fmtNumber(value, 3);
    svg.appendChild(label);
  }

  for (const value of xTicks) {
    const x = xScale(value);
    const line = document.createElementNS(svgNS, "line");
    line.setAttribute("x1", x.toFixed(2));
    line.setAttribute("x2", x.toFixed(2));
    line.setAttribute("y1", String(margin.top));
    line.setAttribute("y2", String(height - margin.bottom));
    line.setAttribute("class", "chart-grid");
    svg.appendChild(line);

    const label = document.createElementNS(svgNS, "text");
    label.setAttribute("x", x.toFixed(2));
    label.setAttribute("y", String(height - margin.bottom + 17));
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("class", "chart-axis-label");
    label.textContent = fmtNumber(value, 2);
    svg.appendChild(label);
  }

  const yLabel = document.createElementNS(svgNS, "text");
  yLabel.setAttribute("x", "18");
  yLabel.setAttribute("y", String(margin.top + innerHeight / 2));
  yLabel.setAttribute("transform", `rotate(-90 18 ${margin.top + innerHeight / 2})`);
  yLabel.setAttribute("text-anchor", "middle");
  yLabel.setAttribute("class", "chart-axis-title");
  yLabel.textContent = opts.yLabel ?? opts.yUnit ?? "";
  svg.appendChild(yLabel);

  const xLabel = document.createElementNS(svgNS, "text");
  xLabel.setAttribute("x", String(margin.left + innerWidth / 2));
  xLabel.setAttribute("y", String(height - 6));
  xLabel.setAttribute("text-anchor", "middle");
  xLabel.setAttribute("class", "chart-axis-title");
  xLabel.textContent = opts.xLabel ?? "Time (s)";
  svg.appendChild(xLabel);

  opts.series.forEach((series, index) => {
    const color = series.color;
    if (opts.series.length === 1 && innerHeight > 0) {
      const gradientId = `chart-gradient-${(gradientCounter += 1)}`;
      const gradient = document.createElementNS(svgNS, "linearGradient");
      gradient.setAttribute("id", gradientId);
      gradient.setAttribute("x1", "0");
      gradient.setAttribute("x2", "0");
      gradient.setAttribute("y1", "0");
      gradient.setAttribute("y2", "1");
      const stopTop = document.createElementNS(svgNS, "stop");
      stopTop.setAttribute("offset", "0%");
      stopTop.setAttribute("stop-color", color);
      stopTop.setAttribute("stop-opacity", "0.22");
      const stopBottom = document.createElementNS(svgNS, "stop");
      stopBottom.setAttribute("offset", "100%");
      stopBottom.setAttribute("stop-color", color);
      stopBottom.setAttribute("stop-opacity", "0");
      gradient.appendChild(stopTop);
      gradient.appendChild(stopBottom);
      defs.appendChild(gradient);

      const areaPath = pathFor(opts.x, series.values, xScale, yScale);
      if (areaPath) {
        const lastIndex = Math.min(opts.x.length, series.values.length) - 1;
        const area = document.createElementNS(svgNS, "path");
        area.setAttribute(
          "d",
          `${areaPath}L${xScale(opts.x[lastIndex]).toFixed(2)},${yScale(0).toFixed(2)}L${xScale(
            opts.x[0],
          ).toFixed(2)},${yScale(0).toFixed(2)}Z`,
        );
        area.setAttribute("fill", `url(#${gradientId})`);
        area.setAttribute("stroke", "none");
        svg.appendChild(area);
      }
    }

    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", pathFor(opts.x, series.values, xScale, yScale));
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", color);
    path.setAttribute(
      "stroke-width",
      opts.series.length > 3 ? "1.3" : "1.7",
    );
    path.setAttribute("stroke-linejoin", "round");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("opacity", String(opts.series.length > 3 ? 0.9 : 1));
    svg.appendChild(path);

    if (opts.showPeak) {
      let peakIndex = -1;
      let peakAbs = -Infinity;
      series.values.forEach((value, valueIndex) => {
        if (!Number.isFinite(value)) return;
        if (Math.abs(value) > peakAbs) {
          peakAbs = Math.abs(value);
          peakIndex = valueIndex;
        }
      });
      if (peakIndex >= 0 && opts.x[peakIndex] !== undefined) {
        const cx = xScale(opts.x[peakIndex]);
        const cy = yScale(series.values[peakIndex]);
        const dot = document.createElementNS(svgNS, "circle");
        dot.setAttribute("cx", cx.toFixed(2));
        dot.setAttribute("cy", cy.toFixed(2));
        dot.setAttribute("r", "3.4");
        dot.setAttribute("fill", color);
        dot.setAttribute("stroke", "#08111d");
        dot.setAttribute("stroke-width", "1.5");
        dot.setAttribute("class", `peak-dot peak-${index}`);
        svg.appendChild(dot);
      }
    }
  });

  const hover = document.createElementNS(svgNS, "g");
  hover.setAttribute("class", "chart-hover");
  hover.setAttribute("visibility", "hidden");
  const hoverLine = document.createElementNS(svgNS, "line");
  hoverLine.setAttribute("y1", String(margin.top));
  hoverLine.setAttribute("y2", String(height - margin.bottom));
  hoverLine.setAttribute("class", "chart-crosshair");
  hover.appendChild(hoverLine);
  const hoverDots = opts.series.map((series) => {
    const dot = document.createElementNS(svgNS, "circle");
    dot.setAttribute("r", "3.2");
    dot.setAttribute("fill", series.color);
    hover.appendChild(dot);
    return dot;
  });
  const hoverRect = document.createElementNS(svgNS, "rect");
  hoverRect.setAttribute("x", String(margin.left));
  hoverRect.setAttribute("y", String(margin.top));
  hoverRect.setAttribute("width", String(innerWidth));
  hoverRect.setAttribute("height", String(innerHeight));
  hoverRect.setAttribute("fill", "transparent");
  svg.appendChild(hoverRect);
  svg.appendChild(hover);

  const tooltip = h("div", { class: "chart-tooltip", attrs: { role: "status" } });
  const wrapper = h(
    "figure",
    { class: "chart" },
    opts.title
      ? h(
          "figcaption",
          { class: "chart-head" },
          h("strong", { text: opts.title }),
          opts.subtitle ? h("span", { text: opts.subtitle }) : null,
        )
      : null,
    h("div", { class: "chart-canvas" }, svg, tooltip),
    h(
      "div",
      { class: "chart-legend" },
      ...opts.series.map((series) =>
        h(
          "span",
          { class: "legend-item" },
          h("i", { attrs: { style: `background:${series.color}` } }),
          series.label,
        ),
      ),
    ),
  );

  hoverRect.addEventListener("pointermove", (event) => {
    const bounds = svg.getBoundingClientRect();
    if (!bounds.width) return;
    const localX = ((event as PointerEvent).clientX - bounds.left) / bounds.width;
    const svgX = localX * width;
    const fraction = (svgX - margin.left) / innerWidth;
    if (fraction < 0 || fraction > 1) return;
    const time = xMin + fraction * (xMax - xMin);
    let nearest = 0;
    let best = Infinity;
    opts.x.forEach((value, index) => {
      const distance = Math.abs(value - time);
      if (distance < best) {
        best = distance;
        nearest = index;
      }
    });
    const xValue = opts.x[nearest];
    if (!Number.isFinite(xValue)) return;
    const xPixel = xScale(xValue);
    hoverLine.setAttribute("x1", xPixel.toFixed(2));
    hoverLine.setAttribute("x2", xPixel.toFixed(2));
    opts.series.forEach((series, index) => {
      const value = series.values[nearest];
      const dot = hoverDots[index];
      if (!Number.isFinite(value)) {
        dot.setAttribute("visibility", "hidden");
        return;
      }
      dot.setAttribute("visibility", "visible");
      dot.setAttribute("cx", xPixel.toFixed(2));
      dot.setAttribute("cy", yScale(value).toFixed(2));
    });
    hover.setAttribute("visibility", "visible");

    const rows = opts.series
      .filter((series) => Number.isFinite(series.values[nearest]))
      .map(
        (series) =>
          `<span class="tt-row"><i style="background:${series.color}"></i>${series.label}<b>${fmtNumber(
            series.values[nearest],
            4,
          )}</b></span>`,
      )
      .join("");
    tooltip.innerHTML = `<span class="tt-time">t = ${fmtNumber(xValue, 3)} s</span>${rows}`;
    tooltip.classList.add("visible");
    const left = Math.min(Math.max(localX * bounds.width + 12, 8), bounds.width - 190);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = "14px";
  });

  hoverRect.addEventListener("pointerleave", () => {
    hover.setAttribute("visibility", "hidden");
    tooltip.classList.remove("visible");
  });

  return wrapper;
}

export interface BarRow {
  label: string;
  value: number;
  color?: string;
  note?: string;
}

export function barChart(rows: BarRow[], opts: { title?: string; unit?: string; digits?: number } = {}): HTMLElement {
  const max = Math.max(...rows.map((row) => Math.abs(row.value)), Number.EPSILON);
  const list = h("div", { class: "bar-chart" });
  for (const row of rows) {
    const width = Math.max(2, (Math.abs(row.value) / max) * 100);
    list.appendChild(
      h(
        "div",
        { class: "bar-row" },
        h("span", { class: "bar-label", text: row.label, title: row.label }),
        h(
          "span",
          { class: "bar-track" },
          h("span", {
            class: "bar-fill",
            attrs: {
              style: `width:${width.toFixed(2)}%;${row.color ? `background:${row.color};` : ""}`,
            },
          }),
        ),
        h(
          "span",
          { class: "bar-value" },
          `${fmtNumber(row.value, opts.digits ?? 4)}${opts.unit ? ` ${opts.unit}` : ""}`,
          row.note ? h("small", { text: row.note }) : null,
        ),
      ),
    );
  }
  return h(
    "figure",
    { class: "chart bar-chart-figure" },
    opts.title ? h("figcaption", { class: "chart-head" }, h("strong", { text: opts.title })) : null,
    list,
  );
}
