import type { AppActions, AppState, Store } from "../state";
import { isIfcModel } from "../state";
import { badge, button, card, clear, emptyState, h, icon, kv, progressBar } from "../ui/dom";
import {
  fmtDate,
  fmtDuration,
  fmtNumber,
  fmtWithUnit,
  humanizeKey,
  statusTone,
} from "../ui/format";

export class SimulationPanel {
  private store: Store;
  private actions: AppActions;
  private root: HTMLElement;
  private unsubscribe: (() => void) | null = null;

  constructor(store: Store, actions: AppActions) {
    this.store = store;
    this.actions = actions;
    this.root = h("div", { class: "panel-stack" });
  }

  mount(container: HTMLElement): void {
    container.appendChild(this.root);
    this.unsubscribe = this.store.subscribe((state, changed) => {
      const keys: (keyof AppState)[] = [
        "analysisModels",
        "groundMotions",
        "selectedAnalysisId",
        "selectedGroundMotionId",
        "modelDetail",
        "job",
        "jobStarting",
        "recentJobs",
        "logContent",
      ];
      if (keys.some((key) => changed.has(key))) this.render(state);
    });
    this.render(this.store.state);
  }

  private render(state: Readonly<AppState>): void {
    clear(this.root);
    this.root.appendChild(this.setupCard(state));
    this.root.appendChild(this.jobCard(state));
    this.root.appendChild(this.historyCard(state));
  }

  private setupCard(state: Readonly<AppState>): HTMLElement {
    const analysis = state.analysisModels.find((model) => model.id === state.selectedAnalysisId) ?? null;
    const groundMotion =
      state.groundMotions.find((motion) => motion.id === state.selectedGroundMotionId) ?? null;
    const running = this.isRunning(state);
    const ifcRequired = Boolean(analysis?.requires_verified_ifc);
    const ifcReady = Boolean(state.modelDetail?.model.verified_reference_match);
    const unavailable = analysis ? !analysis.available : true;
    const blocked = ifcRequired && !ifcReady;
    const canRun =
      Boolean(analysis) &&
      Boolean(groundMotion) &&
      !running &&
      !state.jobStarting &&
      !unavailable &&
      !blocked;

    const analysisSelect = h("select", {
      class: "select",
      attrs: { "aria-label": "Analysis model" },
    });
    for (const model of state.analysisModels) {
      const option = h("option", {
        text: `${model.name}${model.status === "experimental" ? " (experimental)" : ""}`,
        attrs: { value: model.id },
      });
      if (!model.available) option.disabled = true;
      if (model.id === state.selectedAnalysisId) option.selected = true;
      analysisSelect.appendChild(option);
    }
    analysisSelect.addEventListener("change", () => this.actions.selectAnalysisModel(analysisSelect.value));

    const gmSelect = h("select", {
      class: "select",
      attrs: { "aria-label": "Ground motion" },
    });
    for (const motion of state.groundMotions) {
      const enabledForModel = Boolean(analysis?.ground_motion_ids.includes(motion.id));
      const option = h("option", {
        text: motion.name,
        attrs: { value: motion.id },
      });
      if (!motion.enabled || !enabledForModel) option.disabled = true;
      if (motion.id === state.selectedGroundMotionId) option.selected = true;
      gmSelect.appendChild(option);
    }
    gmSelect.addEventListener("change", () => this.actions.selectGroundMotion(gmSelect.value));

    const disabledReason =
      groundMotion && !groundMotion.enabled
        ? groundMotion.reason
        : !analysis?.ground_motion_ids.includes(groundMotion?.id ?? "")
          ? analysis?.disabled_ground_motions[groundMotion?.id ?? ""]
          : null;

    const unitRows = analysis
      ? Object.entries(analysis.units).map(([key, value]) =>
          kv(humanizeKey(key), value),
        )
      : [];

    const runLabel = running
      ? "Simulation running…"
      : state.jobStarting
        ? "Submitting…"
        : "Run simulation";

    return card(
      "Simulation setup",
      {
        icon: "play",
        subtitle: analysis ? analysis.solver : undefined,
        actions: analysis
          ? badge(analysis.status, statusTone(analysis.status))
          : null,
      },
      h("label", { class: "field" }, h("span", { text: "Analysis model" }), analysisSelect),
      analysis
        ? h(
            "p",
            { class: "muted small model-description" },
            analysis.description,
          )
        : emptyState("No analysis model registry was returned by the backend.", "alert"),
      analysis
        ? h(
            "div",
            { class: "provenance-strip" },
            icon(isIfcModel(analysis) ? "alert" : "info", 14),
            h("span", { text: analysis.provenance }),
          )
        : null,
      h("label", { class: "field" }, h("span", { text: "Ground motion" }), gmSelect),
      disabledReason
        ? h(
            "div",
            { class: "warning-strip" },
            icon("warning", 14),
            h("span", { text: disabledReason }),
          )
        : null,
      groundMotion
        ? h(
            "div",
            { class: "kv-list" },
            kv("Record", groundMotion.name),
            kv("Type", humanizeKey(groundMotion.kind)),
            kv("Record dt", groundMotion.dt_s ? `${fmtNumber(groundMotion.dt_s, 3)} s` : "—"),
            kv(
              "Scale factor",
              groundMotion.scale_factor === null
                ? "—"
                : `${fmtNumber(groundMotion.scale_factor, 3)}${groundMotion.scale_factor_note ? ` (${groundMotion.scale_factor_note})` : ""}`,
            ),
            kv("Rows", groundMotion.nrows ? groundMotion.nrows.toLocaleString() : "—"),
            kv("Validated with", groundMotion.validated_with.join(", ") || "—"),
          )
        : null,
      analysis
        ? h(
            "details",
            { class: "fold" },
            h(
              "summary",
              {},
              icon("waveform", 14),
              h("span", { text: "Inputs, units and time stepping" }),
            ),
            h(
              "div",
              { class: "kv-list" },
              kv("Analysis dt", `${fmtNumber(analysis.time_step_s, 3)} s`),
              kv("Steps", analysis.nsteps.toLocaleString()),
              kv("Duration", `${fmtNumber(analysis.duration_s, 3)} s`),
              kv("Record dt", analysis.ground_motion_dt_s ? `${analysis.ground_motion_dt_s} s` : "—"),
              ...unitRows,
            ),
          )
        : null,
      analysis?.element_level_mapping_note
        ? h(
            "div",
            { class: "info-strip" },
            icon("info", 14),
            h("span", { text: analysis.element_level_mapping_note }),
          )
        : null,
      blocked
        ? h(
            "div",
            { class: "warning-strip strong" },
            icon("alert", 15),
            h("span", {
              text: "This analysis requires the verified reference IFC. Load the verified sample (or upload the byte-identical file) in the IFC panel first.",
            }),
          )
        : null,
      unavailable && analysis && !blocked
        ? h(
            "div",
            { class: "warning-strip" },
            icon("alert", 14),
            h("span", { text: analysis.unavailable_reason ?? "This analysis is unavailable." }),
          )
        : null,
      h(
        "div",
        { class: "run-row" },
        button(runLabel, {
          variant: "primary",
          icon: "play",
          onClick: () => this.actions.runJob(),
          disabled: !canRun,
          title: canRun ? "Execute the selected analysis" : "Resolve the requirements above first",
        }),
        h("span", {
          class: "muted small",
          text: analysis ? `Δt ${analysis.time_step_s}s · ${analysis.nsteps.toLocaleString()} steps` : "",
        }),
      ),
    );
  }

  private jobCard(state: Readonly<AppState>): HTMLElement {
    const job = state.job;
    if (!job) {
      return card(
        "Job status",
        { icon: "clock" },
        emptyState("No simulation has been run in this session.", "clock"),
      );
    }
    const running = this.isRunning(state);
    const tone = statusTone(job.status);

    const body: (HTMLElement | null)[] = [
      h(
        "div",
        { class: "job-head" },
        badge(job.status, tone),
        h("span", { class: "mono small", text: job.job_id }),
      ),
      running ? progressBar(job.progress, "Simulation progress") : null,
      h(
        "div",
        { class: "job-phase" },
        running ? h("span", { class: "spinner small" }) : icon(tone === "good" ? "check" : "clock", 14),
        h("strong", { text: humanizeKey(job.phase) }),
        h("span", { class: "muted", text: job.message }),
      ),
      h(
        "div",
        { class: "kv-list" },
        kv("Model", job.analysis_model_name),
        kv("Ground motion", job.ground_motion_name),
        job.ifc_model_filename ? kv("IFC source", job.ifc_model_filename) : null,
        kv("Submitted", fmtDate(job.created_at)),
        kv("Finished", fmtDate(job.finished_at)),
        kv("Duration", fmtDuration(job.duration_s)),
        job.analysis_model_kind === "ifc_derived"
          ? kv("Note", "IFC-derived diagnostic can take several minutes.")
          : null,
      ),
    ].filter((entry): entry is HTMLElement => entry !== null);

    if (job.result_summary) {
      const summary = job.result_summary;
      body.push(
        h(
          "div",
          { class: "metric-grid compact three" },
          this.miniMetric(
            "Max displacement",
            fmtWithUnit(summary.max_displacement.value, summary.max_displacement.unit, 3),
            summary.max_displacement.node ? `node ${summary.max_displacement.node}` : undefined,
          ),
          this.miniMetric(
            "Peak drift",
            summary.peak_storey_drift.value === null
              ? "—"
              : `${fmtNumber(summary.peak_storey_drift.value, 6)} (${fmtNumber(summary.peak_storey_drift.percent, 5)}%)`,
            summary.peak_storey_drift.storey ? `storey ${summary.peak_storey_drift.storey}` : undefined,
          ),
          this.miniMetric(
            "Peak acceleration",
            fmtWithUnit(summary.peak_acceleration.value, summary.peak_acceleration.unit, 2),
            summary.peak_acceleration.node ? `node ${summary.peak_acceleration.node}` : undefined,
          ),
        ),
      );
    }

    if (job.error) {
      body.push(
        h(
          "div",
          { class: "error-box" },
          h("div", { class: "error-title" }, icon("alert", 15), h("strong", { text: job.error.type })),
          h("p", { text: job.error.message }),
          job.error.hint ? h("p", { class: "muted", text: job.error.hint }) : null,
          job.error.details
            ? h("pre", { class: "log-pre compact", text: JSON.stringify(job.error.details, null, 2) })
            : null,
          job.error.log_tail
            ? h(
                "details",
                { class: "fold" },
                h("summary", {}, h("span", { text: "Solver log tail" })),
                h("pre", { class: "log-pre", text: job.error.log_tail }),
              )
            : null,
          h(
            "div",
            { class: "inline-actions" },
            button("Load solver log", {
              variant: "secondary",
              small: true,
              icon: "file",
              onClick: () => this.actions.loadLog("solver"),
            }),
          ),
          state.logContent.solver
            ? h("pre", { class: "log-pre", text: state.logContent.solver.slice(-5000) })
            : null,
        ),
      );
    }

    return card(
      "Job status",
      {
        icon: "clock",
        actions: job.can_download_results
          ? badge("results ready", "good")
          : running
            ? badge("running", "active")
            : badge(job.status, tone),
      },
      ...body,
    );
  }

  private historyCard(state: Readonly<AppState>): HTMLElement {
    const jobs = state.recentJobs.slice(0, 6);
    return card(
      "Recent runs",
      {
        icon: "layers",
        actions: button("Refresh", {
          variant: "ghost",
          small: true,
          icon: "refresh",
          onClick: () => this.actions.refreshJobs(),
        }),
      },
      jobs.length
        ? h(
            "div",
            { class: "history-list" },
            ...jobs.map((job) =>
              h(
                "button",
                {
                  class: `history-row${state.job?.job_id === job.job_id ? " active" : ""}`,
                  attrs: { type: "button" },
                  on: { click: () => this.actions.loadJob(job.job_id) },
                },
                h(
                  "span",
                  { class: "history-main" },
                  h("span", { class: "history-title", text: job.analysis_model_name }),
                  h("span", {
                    class: "history-meta",
                    text: `${fmtDate(job.created_at)} · ${fmtDuration(job.duration_s)}`,
                  }),
                ),
                badge(job.status, statusTone(job.status)),
              ),
            ),
          )
        : h("p", { class: "muted small", text: "No job history returned by the backend." }),
    );
  }

  private miniMetric(label: string, value: string, note?: string): HTMLElement {
    return h(
      "div",
      { class: "mini-metric" },
      h("span", { class: "mini-value", text: value, title: value }),
      h("span", { class: "mini-label", text: label }),
      note ? h("span", { class: "mini-note", text: note }) : null,
    );
  }

  private isRunning(state: Readonly<AppState>): boolean {
    const status = state.job?.status;
    return status === "queued" || status === "running";
  }
}
