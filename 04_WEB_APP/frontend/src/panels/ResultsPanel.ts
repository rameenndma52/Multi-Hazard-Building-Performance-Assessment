import { barChart, lineChart, type ChartSeries } from "../charts";
import { buildResponseScene, type ResponseClass, type ResponseMetric } from "../response";
import type { AppActions, AppState, Store } from "../state";
import type { Artifact, JobRecord, Metric, ResultsPayload } from "../types";
import { artifactUrl, resultsCsvUrl } from "../api";
import { badge, button, clear, emptyState, h, icon, kv, progressBar } from "../ui/dom";
import {
  fmtBytes,
  fmtDate,
  fmtDuration,
  fmtNumber,
  fmtPercent,
  fmtWithUnit,
  humanizeKey,
  statusTone,
} from "../ui/format";

type TabId = "overview" | "histories" | "response" | "assumptions" | "artifacts" | "logs";

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "frame" },
  { id: "histories", label: "Time histories", icon: "waveform" },
  { id: "response", label: "Sway & colours", icon: "layers" },
  { id: "assumptions", label: "Assumptions", icon: "shield" },
  { id: "artifacts", label: "Artifacts", icon: "file" },
  { id: "logs", label: "Logs", icon: "file" },
];

const SERIES_COLORS = ["#38bdf8", "#22d3ee", "#a78bfa", "#fbbf24", "#34d399", "#f472b6"];

export class ResultsPanel {
  private store: Store;
  private actions: AppActions;
  private root: HTMLElement;
  private tab: TabId = "overview";
  private currentJobId: string | null = null;
  private unsubscribe: (() => void) | null = null;
  private responseMetric: ResponseMetric | null = null;
  private responsePlaying = false;
  private responseSpeed = 1;
  private playButton: HTMLButtonElement | null = null;

  constructor(store: Store, actions: AppActions) {
    this.store = store;
    this.actions = actions;
    this.root = h("div", { class: "results-inner" });
  }

  mount(container: HTMLElement): void {
    container.appendChild(this.root);
    this.unsubscribe = this.store.subscribe((state, changed) => {
      const keys: (keyof AppState)[] = [
        "results",
        "job",
        "artifacts",
        "logContent",
        "logLoading",
        "viewerMode",
      ];
      if (!keys.some((key) => changed.has(key))) return;
      if (state.job?.job_id !== this.currentJobId) {
        this.currentJobId = state.job?.job_id ?? null;
        this.tab = "overview";
      }
      this.render(state);
    });
    this.render(this.store.state);
  }

  private render(state: Readonly<AppState>): void {
    clear(this.root);
    if (state.viewerMode !== "analytical" && this.responseMetric) {
      this.responseMetric = null;
      this.responsePlaying = false;
    }
    const job = state.job;
    const results = state.results;

    if (!job) {
      this.root.appendChild(
        h(
          "div",
          { class: "results-empty" },
          icon("waveform", 28),
          h("h3", { text: "No results loaded" }),
          h("p", {
            text: "Configure and run a simulation, or open a completed run from Recent runs. Results are read from the solver's recorded files — nothing is fabricated in the browser.",
          }),
        ),
      );
      return;
    }

    this.root.appendChild(this.header(state, job));
    this.root.appendChild(this.tabBar());

    if (!results) {
      this.root.appendChild(this.pending(state, job));
      return;
    }

    const body = h("div", { class: "results-body" });
    switch (this.tab) {
      case "overview":
        body.appendChild(this.overview(state, job, results));
        break;
      case "histories":
        body.appendChild(this.histories(results));
        break;
      case "response":
        body.appendChild(this.response(state, job, results));
        break;
      case "assumptions":
        body.appendChild(this.assumptions(results));
        break;
      case "artifacts":
        body.appendChild(this.artifacts(state, job, results));
        break;
      case "logs":
        body.appendChild(this.logs(state, job));
        break;
    }
    this.root.appendChild(body);
  }

  private header(state: Readonly<AppState>, job: JobRecord): HTMLElement {
    return h(
      "div",
      { class: "results-header" },
      h(
        "div",
        { class: "results-title" },
        h(
          "div",
          { class: "results-title-row" },
          h("h2", { text: "Simulation results" }),
          badge(job.status, statusTone(job.status)),
          job.result_status ? badge(job.result_status, statusTone(job.result_status)) : null,
        ),
        h(
          "div",
          { class: "results-subtitle" },
          h("strong", { text: job.analysis_model_name }),
          h("span", { class: "dot-sep", text: "·" }),
          h("span", { text: job.ground_motion_name }),
          h("span", { class: "dot-sep", text: "·" }),
          h("span", { class: "mono", text: job.job_id }),
        ),
      ),
      h(
        "div",
        { class: "results-actions" },
        state.results
          ? h(
              "a",
              {
                class: "btn secondary sm",
                attrs: { href: resultsCsvUrl(job.job_id), download: "" },
              },
              icon("download", 14),
              h("span", { text: "Download CSV" }),
            )
          : null,
        h(
          "a",
          {
            class: "btn ghost sm",
            attrs: { href: `/api/jobs/${encodeURIComponent(job.job_id)}/artifacts`, target: "_blank", rel: "noreferrer" },
            title: "Open artifact listing JSON",
          },
          icon("file", 14),
          h("span", { text: "Artifact index" }),
        ),
      ),
    );
  }

  private tabBar(): HTMLElement {
    const bar = h("div", { class: "tabs", attrs: { role: "tablist", "aria-label": "Result views" } });
    for (const tab of TABS) {
      const active = tab.id === this.tab;
      const node = h(
        "button",
        {
          class: `tab${active ? " active" : ""}`,
          attrs: {
            type: "button",
            role: "tab",
            "aria-selected": active ? "true" : "false",
          },
          on: {
            click: () => {
              this.tab = tab.id;
              this.render(this.store.state);
            },
          },
        },
        icon(tab.icon, 14),
        h("span", { text: tab.label }),
      );
      bar.appendChild(node);
    }
    return bar;
  }

  private pending(state: Readonly<AppState>, job: JobRecord): HTMLElement {
    if (job.status === "running" || job.status === "queued") {
      return h(
        "div",
        { class: "results-pending" },
        h("div", { class: "loading-block" }, h("span", { class: "spinner" }), h("p", { text: job.message })),
        progressBar(job.progress, "Simulation progress"),
        h(
          "p",
          { class: "muted small" },
          job.analysis_model_kind === "ifc_derived"
            ? "The IFC-derived 22,079-node diagnostic run typically takes several minutes. Polling continues automatically."
            : "The validated OpenSees benchmark typically completes in about 30 seconds.",
        ),
      );
    }
    if (job.status === "failed") {
      return h(
        "div",
        { class: "results-pending" },
        h(
          "div",
          { class: "error-box" },
          h("div", { class: "error-title" }, icon("alert", 16), h("strong", { text: job.error?.type ?? "Job failed" })),
          h("p", { text: job.error?.message ?? job.message }),
          job.error?.hint ? h("p", { class: "muted", text: job.error.hint }) : null,
        ),
        button("Load solver log", {
          variant: "secondary",
          small: true,
          icon: "file",
          onClick: () => this.actions.loadLog("solver"),
        }),
        state.logContent.solver ? h("pre", { class: "log-pre", text: state.logContent.solver }) : null,
      );
    }
    return h(
      "div",
      { class: "results-pending" },
      emptyState(
        "This job reports completion but its parsed results payload is not available. Inspect the job log or artifact listing.",
        "alert",
      ),
    );
  }

  private overview(state: Readonly<AppState>, job: JobRecord, results: ResultsPayload): HTMLElement {
    const metrics = results.metrics;
    const isIfc = job.analysis_model_kind === "ifc_derived";
    const displacement = metrics.max_displacement;
    const drift = metrics.peak_storey_drift;
    const acceleration = metrics.peak_acceleration;
    const base = metrics.base_reactions;

    const tiles = h(
      "div",
      { class: "metric-grid results-metrics" },
      this.metricTile(
        "Max displacement",
        "frame",
        displacement,
        fmtWithUnit(displacement.value, displacement.unit, 4),
        displacement.time_s !== null && displacement.time_s !== undefined
          ? `t = ${fmtNumber(displacement.time_s, 3)} s`
          : null,
        this.metricLocation(displacement),
        displacement.available ? "good" : "warn",
      ),
      this.metricTile(
        "Peak storey drift",
        "layers",
        drift,
        drift.value === null || drift.value === undefined
          ? "—"
          : `${fmtNumber(drift.value, 6)}  (${fmtPercent(drift.percent, 5)})`,
        drift.time_s !== null && drift.time_s !== undefined ? `t = ${fmtNumber(drift.time_s, 3)} s` : null,
        drift.storey ? `storey ${drift.storey}` : null,
        drift.available ? "good" : "warn",
      ),
      this.metricTile(
        "Peak acceleration",
        "waveform",
        acceleration,
        acceleration.available
          ? fmtWithUnit(acceleration.value, acceleration.unit, 3)
          : "—",
        acceleration.time_s !== null && acceleration.time_s !== undefined
          ? `t = ${fmtNumber(acceleration.time_s, 3)} s`
          : null,
        this.metricLocation(acceleration),
        acceleration.source?.toLowerCase().includes("derived") ? "warn" : acceleration.available ? "good" : "warn",
        acceleration.source?.toLowerCase().includes("derived") ? "derived" : undefined,
      ),
      this.metricTile(
        "Base reaction / shear",
        "shield",
        base,
        base.available ? fmtWithUnit(base.value, base.unit, 4) : "Not reported",
        base.status ? humanizeKey(base.status) : null,
        base.available ? base.source : base.reason,
        base.available ? "good" : "warn",
      ),
    );

    const details = h(
      "div",
      { class: "results-grid" },
      h(
        "div",
        { class: "detail-card" },
        h("h4", { text: "Analysis inputs" }),
        h(
          "div",
          { class: "kv-list" },
          kv("Analysis", results.analysis),
          kv("Model ID", String(results.inputs.analysis_model_id ?? "—"), { mono: true }),
          kv("Ground motion", String(results.inputs.ground_motion_id ?? "—"), { mono: true }),
          kv("Time step", `${fmtNumber(results.inputs.time_step_s, 4)} s`),
          kv("Steps", fmtNumber(results.inputs.nsteps, 0)),
          kv("Duration", `${fmtNumber(results.inputs.duration_s, 3)} s`),
          kv("Native units", String(results.inputs.native_units ?? "—")),
          results.output_row_count
            ? kv("Output rows", fmtNumber(results.output_row_count, 0))
            : null,
          kv("Finished", fmtDate(results.finished_at)),
        ),
        h(
          "details",
          { class: "fold" },
          h("summary", {}, h("span", { text: "Full input record" })),
          h("pre", { class: "json-pre", text: JSON.stringify(results.inputs, null, 2) }),
        ),
      ),
      h(
        "div",
        { class: "detail-card" },
        h("h4", { text: "Provenance & execution" }),
        h(
          "div",
          { class: "provenance-block" },
          icon(isIfc ? "alert" : "shield", 16),
          h("p", { text: results.provenance }),
        ),
        h(
          "div",
          { class: "kv-list" },
          kv("Job", results.status, { class: "mono" }),
          results.solver_process
            ? kv("Solver exit", String(results.solver_process.returncode), {
                class: results.solver_process.returncode === 0 ? "text-good" : "text-bad",
                mono: true,
              })
            : null,
          results.solver_process
            ? kv("Solver duration", fmtDuration(results.solver_process.duration_s))
            : null,
          results.solver_process?.timed_out ? kv("Timeout", "yes", { class: "text-bad" }) : null,
          results.non_finite_values?.length
            ? kv("Non-finite", results.non_finite_values.join(", "), { class: "text-bad" })
            : kv("Non-finite", "none detected", { class: "text-good" }),
        ),
        this.benchmarkBlock(results),
        this.convergenceBlock(results),
        this.mappingBlock(results),
      ),
      drift.by_storey?.length
        ? h(
            "div",
            { class: "detail-card span-2" },
            h("h4", { text: "Peak drift by storey" }),
            barChart(
              drift.by_storey.map((row) => ({
                label: `Storey ${row.storey}`,
                value: row.peak_percent,
                note: `t = ${fmtNumber(row.time_s, 2)} s`,
              })),
              { unit: "%", digits: 5 },
            ),
          )
        : null,
    );

    const footer = h(
      "div",
      { class: "results-footer" },
      h(
        "div",
        { class: "metric-source" },
        icon("info", 14),
        h("span", { text: drift.source ?? "Drift source not reported." }),
      ),
      h("span", {
        class: "muted small",
        text:
          "Charts and summaries are downsampled/aggregated from the solver outputs. Download the CSV for full-resolution records.",
      }),
    );

    return h("div", { class: "overview-wrap" }, tiles, details, footer);
  }

  private metricTile(
    label: string,
    iconName: string,
    metric: Metric,
    primary: string,
    secondary: string | null,
    detail: string | null | undefined,
    tone: "good" | "warn" | "bad",
    tag?: string,
  ): HTMLElement {
    return h(
      "div",
      { class: `metric-tile ${metric.available ? "" : "unavailable"}` },
      h(
        "div",
        { class: "metric-tile-head" },
        h("span", { class: "metric-icon" }, icon(iconName, 16)),
        h("span", { class: "metric-label", text: label }),
        tag ? badge(tag, tone) : metric.available ? null : badge("unavailable", "warn"),
      ),
      h("div", { class: "metric-value", text: primary, title: primary }),
      h(
        "div",
        { class: "metric-secondary" },
        secondary ? h("span", { text: secondary }) : null,
        detail ? h("span", { class: "metric-detail", text: detail }) : null,
      ),
    );
  }

  private metricLocation(metric: Metric): string | null {
    if (metric.node) {
      return `node ${metric.node}${metric.level ? ` · ${metric.level}` : ""}`;
    }
    return metric.source ?? null;
  }

  private benchmarkBlock(results: ResultsPayload): HTMLElement | null {
    const benchmark = results.benchmark;
    if (!benchmark) return null;
    const tcl = benchmark.tcl ?? {};
    const motions = benchmark.ground_motions ?? {};
    return h(
      "details",
      { class: "fold" },
      h(
        "summary",
        {},
        icon("shield", 14),
        h("span", { text: "Benchmark file integrity" }),
      ),
      h(
        "div",
        { class: "kv-list" },
        kv("Tcl", String(tcl.filename ?? "—")),
        kv("Tcl SHA-256", String(tcl.sha256 ?? "—").slice(0, 24) + "…", { mono: true }),
        ...Object.entries(motions).map(([key, motion]) => {
          const value = motion as { filename?: string; sha256?: string };
          return kv(`${key} SHA-256`, String(value.sha256 ?? "—").slice(0, 24) + "…", { mono: true });
        }),
      ),
      h("p", { class: "muted small", text: String(benchmark.note ?? "") }),
    );
  }

  private convergenceBlock(results: ResultsPayload): HTMLElement | null {
    if (!results.convergence) return null;
    const convergence = results.convergence as {
      requested_steps?: number;
      completed_steps?: number;
      failures?: unknown[];
    };
    const failures = convergence.failures ?? [];
    return h(
      "div",
      { class: "convergence" },
      h(
        "div",
        { class: "section-row" },
        h("h4", { text: "Convergence" }),
        badge(
          failures.length === 0 ? "no failures" : `${failures.length} failures`,
          failures.length === 0 ? "good" : "bad",
        ),
      ),
      h(
        "div",
        { class: "kv-list" },
        kv("Requested steps", fmtNumber(convergence.requested_steps, 0)),
        kv("Completed steps", fmtNumber(convergence.completed_steps, 0)),
      ),
      failures.length
        ? h("pre", { class: "json-pre", text: JSON.stringify(failures, null, 2) })
        : null,
    );
  }

  private mappingBlock(results: ResultsPayload): HTMLElement | null {
    const mapping = results.mapping;
    if (!mapping) return null;
    return h(
      "div",
      { class: "mapping-block" },
      h(
        "div",
        { class: "section-row" },
        h("h4", { text: "IFC result mapping" }),
        badge(mapping.level ?? "unverified", "warn"),
      ),
      h("p", { text: mapping.note ?? "No element-level result mapping is available." }),
      h(
        "p",
        { class: "muted small" },
        mapping.element_level_verified
          ? "Element-level mapping verified; colouring may be enabled by a future viewer."
          : "Element-level result colouring is disabled in the viewer.",
      ),
    );
  }

  private histories(results: ResultsPayload): HTMLElement {
    const charts: HTMLElement[] = [];
    const histories = results.time_histories as Record<string, any>;
    const downsampled = histories.downsampled_to_max_points
      ? `Downsampled to ≤ ${histories.downsampled_to_max_points} points for display`
      : undefined;

    if (histories.nodes && Array.isArray(histories.time_s)) {
      const time = histories.time_s as number[];
      const entries = Object.entries(histories.nodes as Record<string, any>).sort(
        (a, b) => Number(a[0]) - Number(b[0]),
      );
      const displacementSeries: ChartSeries[] = entries.map(([id, node], index) => ({
        label: `Node ${id}${node.level ? ` · ${node.level}` : ""}`,
        color: SERIES_COLORS[index % SERIES_COLORS.length],
        values: node.displacement_mm ?? [],
      }));
      const accelerationSeries: ChartSeries[] = entries.map(([id, node], index) => ({
        label: `Node ${id}${node.level ? ` · ${node.level}` : ""}`,
        color: SERIES_COLORS[index % SERIES_COLORS.length],
        values: node.acceleration_mm_s2 ?? [],
      }));
      charts.push(
        lineChart({
          title: "Nodal displacement",
          subtitle: downsampled,
          x: time,
          series: displacementSeries,
          yUnit: "mm",
          yLabel: "Displacement (mm)",
          showPeak: true,
          zeroLine: true,
        }),
      );
      charts.push(
        lineChart({
          title: "Nodal acceleration",
          subtitle: "Derived by central second difference of recorded displacement; not a direct recorder.",
          x: time,
          series: accelerationSeries,
          yUnit: "mm/s²",
          yLabel: "Acceleration (mm/s²)",
          showPeak: true,
          zeroLine: true,
        }),
      );
      if (histories.storey_drift?.time_s) {
        const drift = histories.storey_drift;
        const driftSeries: ChartSeries[] = Object.entries(drift)
          .filter(([key]) => key !== "time_s")
          .map(([key, values], index) => ({
            label: humanizeKey(key),
            color: SERIES_COLORS[index % SERIES_COLORS.length],
            values: values as number[],
          }));
        charts.push(
          lineChart({
            title: "Storey drift ratio",
            subtitle: "Centre-column relative displacement divided by 3.6576 m storey height.",
            x: drift.time_s as number[],
            series: driftSeries,
            yUnit: "ratio",
            yLabel: "Drift ratio",
            showPeak: true,
            zeroLine: true,
          }),
        );
      }
    } else if (histories.displacement) {
      const displacement = histories.displacement;
      charts.push(
        lineChart({
          title: "Maximum recorded nodal displacement",
          subtitle: "Sampled at 20 nodes; not a global model maximum.",
          x: displacement.time_s as number[],
          series: [
            {
              label: "Recorded nodes",
              color: SERIES_COLORS[0],
              values: displacement.value as number[],
            },
          ],
          yUnit: "mm",
          yLabel: "Displacement (mm)",
          showPeak: true,
          zeroLine: true,
        }),
      );
      if (histories.acceleration) {
        charts.push(
          lineChart({
            title: "Maximum recorded nodal acceleration",
            subtitle: "Direct acceleration recorder; sampled at 20 nodes.",
            x: histories.acceleration.time_s as number[],
            series: [
              {
                label: "Recorded nodes",
                color: SERIES_COLORS[1],
                values: histories.acceleration.value as number[],
              },
            ],
            yUnit: "mm/s²",
            yLabel: "Acceleration (mm/s²)",
            showPeak: true,
            zeroLine: true,
          }),
        );
      }
      if (histories.base_shear) {
        charts.push(
          lineChart({
            title: "Base shear",
            subtitle: "Sum of recorded base reactions in model force units.",
            x: histories.base_shear.time_s as number[],
            series: [
              {
                label: "Base shear",
                color: SERIES_COLORS[2],
                values: histories.base_shear.value as number[],
              },
            ],
            yUnit: "force units",
            yLabel: "Base shear (model force units)",
            showPeak: true,
            zeroLine: true,
          }),
        );
      }
      if (
        Array.isArray(histories.storey_drift) &&
        Array.isArray(histories.storey_drift_time_s)
      ) {
        charts.push(
          lineChart({
            title: "Storey drift ratio",
            subtitle: "Geometric z-binning estimate from the verified workflow.",
            x: histories.storey_drift_time_s as number[],
            series: histories.storey_drift.map(
              (row: { pair?: string; value: number[] }, index: number) => ({
                label: row.pair ?? `Storey ${index + 1}`,
                color: SERIES_COLORS[index % SERIES_COLORS.length],
                values: row.value,
              }),
            ),
            yUnit: "ratio",
            yLabel: "Drift ratio",
            showPeak: true,
            zeroLine: true,
          }),
        );
      }
    }

    if (!charts.length) {
      return emptyState("This results payload contains no plottable time histories.", "waveform");
    }
    return h(
      "div",
      { class: "histories-wrap" },
      h(
        "div",
        { class: "info-strip" },
        icon("info", 14),
        h("span", {
          text: "All curves are generated from the returned solver arrays. Tooltips show the nearest recorded sample; full data is in the CSV.",
        }),
      ),
      ...charts,
    );
  }

  private response(state: Readonly<AppState>, job: JobRecord, results: ResultsPayload): HTMLElement {
    const isIfc = job.analysis_model_kind === "ifc_derived" || Boolean(results.mapping);
    if (isIfc) {
      return h(
        "div",
        { class: "response-wrap" },
        h(
          "div",
          { class: "info-strip warn" },
          icon("alert", 14),
          h("span", {
            text:
              "3D sway and colouring are disabled for IFC-derived runs: their mapping is material-group-level only, so element colours would be fabricated. The validated Example 4 benchmark is the only run with level-resolved response.",
          }),
        ),
      );
    }

    const metric = this.responseMetric;
    const preview = buildResponseScene(results, metric ?? "drift");
    const scene = preview.scene;

    const picker = h("div", {
      class: "segmented response-picker",
      attrs: { role: "group", "aria-label": "Response quantity" },
    });
    const options: [ResponseMetric, string, string][] = [
      ["drift", "Drift ratio", "layers"],
      ["displacement", "Displacement", "frame"],
      ["acceleration", "Acceleration", "waveform"],
    ];
    for (const [key, label, iconName] of options) {
      const active = metric === key;
      picker.appendChild(
        h(
          "button",
          {
            class: `segment${active ? " active" : ""}`,
            attrs: { type: "button", "aria-pressed": active ? "true" : "false" },
            on: {
              click: () => {
                this.responseMetric = key;
                this.responsePlaying = false;
                this.actions.setResponseMode(key);
                this.render(this.store.state);
              },
            },
          },
          icon(iconName, 14),
          h("span", { text: label }),
        ),
      );
    }

    this.playButton = button(this.responsePlaying ? "Pause" : "Play sway", {
      variant: "primary",
      icon: this.responsePlaying ? "pause" : "play",
      disabled: !metric,
      title: metric ? "Animate the recorded response" : "Choose a metric first",
      onClick: () => {
        if (!this.responseMetric) return;
        this.responsePlaying = !this.responsePlaying;
        this.actions.setResponsePlayback(this.responsePlaying);
        this.setPlaying(this.responsePlaying);
      },
    });

    const speedGroup = h("div", {
      class: "segmented response-speed",
      attrs: { role: "group", "aria-label": "Playback speed" },
    });
    for (const speed of [1, 2, 4]) {
      const active = this.responseSpeed === speed;
      speedGroup.appendChild(
        h(
          "button",
          {
            class: `segment${active ? " active" : ""}`,
            attrs: { type: "button", "aria-pressed": active ? "true" : "false" },
            on: {
              click: () => {
                this.responseSpeed = speed;
                this.actions.setResponseSpeed(speed);
                this.render(this.store.state);
              },
            },
          },
          h("span", { text: `${speed}×` }),
        ),
      );
    }

    const scrubber = h("input", {
      class: "range",
      attrs: {
        type: "range",
        min: 0,
        max: 1000,
        step: 1,
        value: 0,
        "aria-label": "Response time",
        disabled: !metric,
      },
      on: {
        input: (event) => {
          const value = Number((event.target as HTMLInputElement).value);
          this.actions.setResponseProgress(value / 1000);
        },
      },
    });

    const legend = scene
      ? h(
          "div",
          { class: "legend-grid" },
          ...scene.classes.map((item: ResponseClass) =>
            h(
              "div",
              { class: "legend-item" },
              h("span", { class: "legend-swatch", attrs: { style: `background:${item.color}` } }),
              h("span", { text: item.label }),
            ),
          ),
        )
      : null;

    return h(
      "div",
      { class: "response-wrap" },
      h(
        "div",
        { class: "detail-card" },
        h(
          "div",
          { class: "section-row" },
          h("h4", { text: "3D response: sway and storey colouring" }),
          badge(metric ? "active" : "choose a metric", metric ? "good" : "neutral"),
        ),
        h("p", {
          class: "muted small",
          text:
            "Colours and sway come from the recorded nodal response of the validated Example 4 frame. The 3D view switches to the Analytical schematic so the frame can deform.",
        }),
        h("div", { class: "response-controls" }, picker),
        h("div", { class: "response-controls" }, this.playButton, speedGroup),
        h("div", { class: "response-scrub" }, scrubber),
        !metric
          ? h(
              "div",
              { class: "info-strip" },
              icon("info", 14),
              h("span", {
                text: "Choose a metric above to colour the frame and enable the sway animation.",
              }),
            )
          : null,
        scene?.peak
          ? h("p", {
              class: "muted small",
              text: `Peak ${scene.peak.value.toFixed(2)} ${scene.unit} at storey ${scene.peak.level}, t = ${scene.peak.time.toFixed(2)} s.`,
            })
          : null,
        h(
          "div",
          { class: "inline-actions" },
          button("Hide 3D response", {
            variant: "ghost",
            small: true,
            icon: "close",
            onClick: () => {
              this.actions.setResponseMode(null);
              this.responseMetric = null;
              this.responsePlaying = false;
              this.render(this.store.state);
            },
          }),
        ),
      ),
      h(
        "div",
        { class: "detail-card" },
        h("h4", { text: "Legend" }),
        legend,
        h("p", { class: "muted small", text: scene?.note ?? preview.reason ?? "" }),
      ),
      h(
        "div",
        { class: "info-strip" },
        icon("alert", 14),
        h("span", {
          text:
            "Scope: the benchmark records nodal displacements and storey drift only. No element-level stress, strain or damage is computed, and no IFC element mapping exists. Colouring is a storey-level proxy, not an element-level FE demand.",
        }),
      ),
    );
  }

  /** Called by the app when playback starts or stops on its own (end of record). */
  setPlaying(playing: boolean): void {
    this.responsePlaying = playing;
    const node = this.playButton;
    if (!node) return;
    const label = node.lastElementChild as HTMLElement | null;
    if (label) label.textContent = playing ? "Pause" : "Play sway";
    const iconHost = node.firstElementChild as HTMLElement | null;
    if (iconHost?.classList.contains("icon")) {
      iconHost.replaceWith(icon(playing ? "pause" : "play", 16));
    }
  }

  /** A new results payload invalidates any active response view. */
  onNewResults(): void {
    this.responseMetric = null;
    this.responsePlaying = false;
    this.playButton = null;
    if (this.tab === "response") this.render(this.store.state);
  }

  private assumptions(results: ResultsPayload): HTMLElement {
    const section = (title: string, iconName: string, items: string[], tone: string) =>
      h(
        "div",
        { class: `assumption-card ${tone}` },
        h("div", { class: "assumption-head" }, icon(iconName, 15), h("h4", { text: title }), badge(String(items.length), "neutral")),
        items.length
          ? h("ul", { class: "note-list" }, ...items.map((item) => h("li", { text: item })))
          : h("p", { class: "muted small", text: "None reported." }),
      );

    return h(
      "div",
      { class: "assumptions-grid" },
      section("Assumptions", "info", results.assumptions ?? [], "info"),
      section("Missing data", "alert", results.missing_data ?? [], "warn"),
      section("Limitations", "shield", results.limitations ?? [], "muted"),
      h(
        "div",
        { class: "assumption-card span-2 caution" },
        h("div", { class: "assumption-head" }, icon("alert", 15), h("h4", { text: "Use restriction" })),
        h("p", {
          text:
            "These results support workflow verification and numerical inspection. They do not constitute a design check, code acceptance decision, or authoritative seismic assessment unless the missing engineering data listed here is documented and the model is revalidated.",
        }),
      ),
    );
  }

  private artifacts(state: Readonly<AppState>, job: JobRecord, results: ResultsPayload): HTMLElement {
    const artifacts = state.artifacts;
    const primary = artifacts.filter((item) => /results.*\.csv$|web_results\.csv$/i.test(item.name));
    const sorted = [...artifacts].sort((a, b) => a.name.localeCompare(b.name));

    const table = h(
      "table",
      { class: "data-table artifact-table" },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          h("th", { text: "File" }),
          h("th", { text: "Kind" }),
          h("th", { text: "Size" }),
          h("th", { text: "" }),
        ),
      ),
      h(
        "tbody",
        {},
        ...sorted.map((artifact) =>
          this.artifactRow(job, artifact),
        ),
        sorted.length === 0
          ? h("tr", {}, h("td", { attrs: { colspan: 4 }, text: "No artifacts returned." }))
          : null,
      ),
    );

    return h(
      "div",
      { class: "artifacts-wrap" },
      h(
        "div",
        { class: "artifact-actions" },
        h(
          "a",
          {
            class: "btn primary sm",
            attrs: { href: resultsCsvUrl(job.job_id), download: "" },
          },
          icon("download", 14),
          h("span", { text: "Download results CSV" }),
        ),
        primary.length
          ? h("span", {
              class: "muted small",
              text: `Primary file: ${primary[0].name} · ${fmtBytes(primary[0].size_bytes)}`,
            })
          : null,
        h(
          "a",
          {
            class: "btn ghost sm",
            attrs: {
              href: artifactUrl(job.job_id, "solver.log"),
              download: "",
            },
            title: "Download solver.log if this job stores it in its artifact directory",
          },
          icon("file", 14),
          h("span", { text: "solver.log" }),
        ),
      ),
      h(
        "div",
        { class: "info-strip" },
        icon("info", 14),
        h("span", {
          text:
            "Artifacts are copied into a per-job output directory. Raw solver files (e.g. node.out, element_stress.out, node_to_ifc_material_map.csv) are preserved unmodified.",
        }),
      ),
      h("div", { class: "table-scroll" }, table),
      results.artifact_files
        ? h(
            "details",
            { class: "fold" },
            h("summary", {}, h("span", { text: "Artifact manifest" })),
            h("pre", { class: "json-pre", text: JSON.stringify(results.artifact_files, null, 2) }),
          )
        : null,
    );
  }

  private artifactRow(job: JobRecord, artifact: Artifact): HTMLElement {
    return h(
      "tr",
      {},
      h(
        "td",
        {},
        h(
          "a",
          {
            class: "artifact-link",
            attrs: { href: artifactUrl(job.job_id, artifact.name), download: "" },
            title: `Download ${artifact.name}`,
            text: artifact.name,
          },
        ),
      ),
      h("td", {}, badge(artifact.kind || "file", "neutral")),
      h("td", { class: "mono", text: fmtBytes(artifact.size_bytes) }),
      h(
        "td",
        { class: "right" },
        h(
          "a",
          {
            class: "icon-link",
            attrs: { href: artifactUrl(job.job_id, artifact.name), download: "", "aria-label": `Download ${artifact.name}` },
            title: `Download ${artifact.name}`,
          },
          icon("download", 15),
        ),
      ),
    );
  }

  private logs(state: Readonly<AppState>, job: JobRecord): HTMLElement {
    const buttons = h(
      "div",
      { class: "inline-actions" },
      button("Job log", {
        variant: "secondary",
        small: true,
        icon: "file",
        onClick: () => this.actions.loadLog("job"),
        disabled: state.logLoading === "job",
      }),
      button("Solver log", {
        variant: "secondary",
        small: true,
        icon: "file",
        onClick: () => this.actions.loadLog("solver"),
        disabled: state.logLoading === "solver",
      }),
      button("Failure traceback", {
        variant: "ghost",
        small: true,
        icon: "alert",
        onClick: () => this.actions.loadLog("traceback"),
        disabled: state.logLoading === "traceback",
      }),
    );

    const blocks = (["job", "solver", "traceback"] as const)
      .filter((which) => state.logContent[which])
      .map((which) =>
        h(
          "div",
          { class: "log-block" },
          h(
            "div",
            { class: "section-row" },
            h("h4", { text: `${humanizeKey(which)} log` }),
            h(
              "a",
              {
                class: "link small",
                attrs: { href: artifactUrl(job.job_id, which === "solver" ? "solver.log" : "job.log"), download: "" },
              },
              "download",
            ),
          ),
          h("pre", { class: "log-pre", text: state.logContent[which] }),
        ),
      );

    return h(
      "div",
      { class: "logs-wrap" },
      h(
        "div",
        { class: "info-strip" },
        icon("info", 14),
        h("span", {
          text: "Logs are read from the per-job directories. Solver failures are surfaced even when the executable exits with code 0.",
        }),
      ),
      buttons,
      state.logLoading ? h("div", { class: "loading-line" }, h("span", { class: "spinner small" }), "Loading log…") : null,
      ...blocks,
      blocks.length === 0 && !state.logLoading
        ? emptyState("Choose a log to load. Job, solver and failure traceback logs remain on the backend.", "file")
        : null,
    );
  }
}
