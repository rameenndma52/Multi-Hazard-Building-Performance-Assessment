import { api, ApiError } from "./api";
import { ModelPanel } from "./panels/ModelPanel";
import { PropertiesPanel } from "./panels/PropertiesPanel";
import { ResultsPanel } from "./panels/ResultsPanel";
import { SimulationPanel } from "./panels/SimulationPanel";
import { Store, type AppActions, type AppState, type ViewerMode } from "./state";
import { buildResponseScene, type ResponseMetric } from "./response";
import type {
  AnalysisModel,
  ElementRow,
  GroundMotion,
  JobRecord,
  ResultsPayload,
} from "./types";
import { badge, button, clear, h, icon } from "./ui/dom";
import { fmtDate, fmtDuration } from "./ui/format";
import { Viewer } from "./viewer/Viewer";

export class App implements AppActions {
  private store = new Store();
  private viewer: Viewer;
  private modelPanel: ModelPanel;
  private propertiesPanel: PropertiesPanel;
  private simulationPanel: SimulationPanel;
  private resultsPanel: ResultsPanel;

  private healthHost: HTMLElement;
  private viewerStatus: HTMLElement;
  private viewerBadge: HTMLElement;
  private viewerOverlay: HTMLElement;
  private viewerHint: HTMLElement;
  private modeButtons = new Map<ViewerMode, HTMLButtonElement>();
  private toastHost: HTMLElement;
  private pollHandle: number | null = null;
  private noticeTimer: number | null = null;

  constructor(private mountPoint: HTMLElement) {
    this.healthHost = h("div", { class: "health-wrap" });
    this.viewerStatus = h("span", { class: "viewer-status", text: "Initializing viewer…" });
    this.viewerBadge = h("div", { class: "viewer-badge" });
    this.viewerOverlay = h("div", { class: "viewer-overlay-center" });
    this.viewerHint = h("div", { class: "viewer-hint" });
    this.toastHost = h("div", { class: "toast-host", attrs: { "aria-live": "polite" } });

    const viewerContainer = h("div", { class: "viewer-stage", attrs: { "aria-label": "3D IFC viewer" } });
    this.viewer = new Viewer(viewerContainer, {
      onSelect: (guid) => {
        if (guid) void this.selectElement(guid);
        else this.clearSelection();
      },
      onStatus: (message) => {
        this.viewerStatus.textContent = message;
      },
      onError: (message) => this.store.notify(message, "error"),
      onResponseState: (playing) => this.resultsPanel?.setPlaying(playing),
    });

    this.modelPanel = new ModelPanel(this.store, this);
    this.propertiesPanel = new PropertiesPanel(this.store, this);
    this.simulationPanel = new SimulationPanel(this.store, this);
    this.resultsPanel = new ResultsPanel(this.store, this);

    this.buildShell(viewerContainer);
    this.bindStore();
  }

  async start(): Promise<void> {
    this.modelPanel.mount(this.mountPoint.querySelector("#left-panel") as HTMLElement);
    this.propertiesPanel.mount(this.mountPoint.querySelector("#right-properties") as HTMLElement);
    this.simulationPanel.mount(this.mountPoint.querySelector("#right-simulation") as HTMLElement);
    this.resultsPanel.mount(this.mountPoint.querySelector("#results-panel") as HTMLElement);

    try {
      await this.viewer.init();
      this.store.set({ viewerReady: true });
      this.updateViewerChrome(this.store.state);
    } catch (error) {
      this.store.notify(
        `3D viewer failed to initialize: ${error instanceof Error ? error.message : String(error)}`,
        "error",
        "IFC metadata, analysis and results remain available without the viewer.",
      );
      this.viewerStatus.textContent = "Viewer unavailable";
    }

    await Promise.all([this.refreshHealth(), this.refreshModels(), this.refreshJobs(), this.loadGroundMotions()]);

    // Open with the verified reference sample loaded so the dashboard is usable
    // immediately. Reuse an already-registered copy, otherwise register it now.
    if (!this.store.state.selectedModelId) {
      const verified = this.store.state.models.find((model) => model.verified_reference_match);
      if (verified) {
        await this.selectModel(verified.model_id);
      } else {
        await this.loadSample();
      }
    }

    await this.refreshAnalysisModels();
    this.updateViewerChrome(this.store.state);
  }

  // ------------------------------------------------------------------
  // Shell
  // ------------------------------------------------------------------
  private buildShell(viewerContainer: HTMLElement): void {
    const root = h("div", { class: "app-shell" });
    const modeToggle = h("div", { class: "segmented", attrs: { role: "group", "aria-label": "Viewer mode" } });
    for (const [mode, label] of [
      ["original", "Original IFC"],
      ["analytical", "Analytical"],
    ] as [ViewerMode, string][]) {
      const node = h(
        "button",
        {
          class: `segment${mode === "original" ? " active" : ""}`,
          attrs: { type: "button", "aria-pressed": mode === "original" ? "true" : "false" },
          title: mode === "original" ? "Show the uploaded IFC geometry" : "Show the analysis schematic",
          on: { click: () => this.setViewerMode(mode) },
        },
        icon(mode === "original" ? "cube" : "frame", 14),
        h("span", { text: label }),
      );
      this.modeButtons.set(mode, node);
      modeToggle.appendChild(node);
    }

    const toolbar = h(
      "div",
      { class: "viewer-toolbar" },
      h("div", { class: "toolbar-left" }, modeToggle, this.viewerStatus),
      h(
        "div",
        { class: "toolbar-right" },
        button("Fit", {
          variant: "ghost",
          small: true,
          icon: "fit",
          title: "Fit camera to the visible model",
          onClick: () => this.fitView(),
        }),
        button("Grid", {
          variant: "ghost",
          small: true,
          icon: "grid",
          title: "Toggle the ground grid",
          onClick: () => this.toggleGrid(),
        }),
      ),
    );

    const viewerCard = h(
      "section",
      { class: "viewer-card" },
      toolbar,
      viewerContainer,
      this.viewerBadge,
      this.viewerOverlay,
      this.viewerHint,
      h(
        "span",
        {
          class: "viewer-caveat",
          text: "Results are not mapped to IFC elements · no fabricated colours",
          title: "Element-level IFC/result mapping is unverified for both workflows.",
        },
      ),
    );

    const resultsCard = h(
      "section",
      { class: "results-panel", id: "results-panel", attrs: { "aria-label": "Simulation results" } },
    );

    const header = h(
      "header",
      { class: "topbar" },
      h(
        "div",
        { class: "brand" },
        h("div", { class: "brand-mark" }, icon("waveform", 20)),
        h(
          "div",
          { class: "brand-text" },
          h("h1", { text: "Seismic Performance Studio" }),
          h("p", { text: "NDMA · Multi-Hazard Building Performance Assessment" }),
        ),
      ),
      h(
        "div",
        { class: "topbar-context" },
        icon("building", 14),
        h("span", { id: "active-model-label", text: "No IFC model loaded" }),
      ),
      h(
        "div",
        { class: "topbar-right" },
        this.healthHost,
        badge("local · offline assets", "neutral", "No external CDN or font requests are required"),
      ),
    );

    const left = h("aside", {
      class: "side-panel left-panel panel-scroll",
      id: "left-panel",
      attrs: { "aria-label": "IFC model and metadata" },
    });
    const properties = h("div", { id: "right-properties" });
    const simulation = h("div", { id: "right-simulation" });
    const right = h(
      "aside",
      { class: "side-panel right-panel panel-scroll", attrs: { "aria-label": "Element and simulation controls" } },
      properties,
      simulation,
    );

    root.appendChild(header);
    root.appendChild(
      h(
        "main",
        { class: "workspace" },
        left,
        h("section", { class: "center-column" }, viewerCard, resultsCard),
        right,
      ),
    );
    root.appendChild(this.toastHost);
    this.mountPoint.appendChild(root);

    this.renderHealth(this.store.state);
    this.updateViewerChrome(this.store.state);
  }

  private bindStore(): void {
    this.store.subscribe((state, changed) => {
      if (changed.has("health") || changed.has("healthError") || changed.has("healthLoading")) {
        this.renderHealth(state);
      }
      if (
        changed.has("notices" as keyof AppState) ||
        changed.has("notice")
      ) {
        this.renderNotice(state);
      }
      const chromeKeys: (keyof AppState)[] = [
        "selectedModelId",
        "modelDetail",
        "modelLoading",
        "viewerMode",
        "analysisModels",
        "selectedAnalysisId",
      ];
      if (chromeKeys.some((key) => changed.has(key))) {
        this.updateViewerChrome(state);
      }
    });
    this.renderNotice(this.store.state);
  }

  // ------------------------------------------------------------------
  // Header / viewer chrome
  // ------------------------------------------------------------------
  private renderHealth(state: Readonly<AppState>): void {
    clear(this.healthHost);
    if (state.healthLoading) {
      this.healthHost.appendChild(
        h("div", { class: "health-pill" }, h("span", { class: "spinner small" }), h("span", { text: "Connecting…" })),
      );
      return;
    }
    if (state.healthError || !state.health) {
      this.healthHost.appendChild(
        h(
          "div",
          { class: "health-pill bad", title: state.healthError ?? "Backend unreachable" },
          h("span", { class: "dot" }),
          h("span", { text: "Backend offline" }),
          button("Retry", { variant: "ghost", small: true, onClick: () => void this.refreshHealth() }),
        ),
      );
      return;
    }
    const health = state.health;
    const opensees = health.capabilities.opensees_exe.exists;
    const workflow = health.capabilities.ifc_workflow.exists;
    const packages = Object.entries(health.packages)
      .map(([name, version]) => `${name} ${version}`)
      .join(" · ");
    this.healthHost.appendChild(
      h(
        "div",
        { class: "health-pill good", title: packages },
        h("span", { class: "dot" }),
        h("span", { text: "Backend online" }),
        h("span", { class: `cap ${opensees ? "ok" : "bad"}`, text: `OpenSees ${opensees ? "ready" : "missing"}` }),
        h("span", { class: `cap ${workflow ? "ok" : "bad"}`, text: `IFC flow ${workflow ? "ready" : "missing"}` }),
        h("span", { class: "cap", text: `${health.counts.jobs} jobs` }),
      ),
    );
  }

  private updateViewerChrome(state: Readonly<AppState>): void {
    const analysis = state.analysisModels.find((model) => model.id === state.selectedAnalysisId) ?? null;
    for (const [mode, node] of this.modeButtons) {
      const active = mode === state.viewerMode;
      node.classList.toggle("active", active);
      node.setAttribute("aria-pressed", active ? "true" : "false");
    }

    const label = this.mountPoint.querySelector("#active-model-label");
    if (label) {
      label.textContent = state.modelDetail?.model.filename ?? "No IFC model loaded";
      label.setAttribute("title", state.modelDetail?.model.sha256 ?? "");
    }

    clear(this.viewerBadge);
    if (state.viewerMode === "original") {
      this.viewerBadge.appendChild(
        h(
          "div",
          { class: "viewer-badge-inner original" },
          h("span", { class: "vb-label" }, icon("cube", 13), "Original IFC"),
          h("strong", { text: state.modelDetail?.model.filename ?? "No IFC model" }),
          h("small", {
            text: state.modelDetail
              ? "Unmodified uploaded geometry · selection by GlobalId"
              : "Load the verified sample or upload an IFC",
          }),
        ),
      );
    } else {
      const isIfc = analysis?.kind === "ifc_derived";
      this.viewerBadge.appendChild(
        h(
          "div",
          { class: "viewer-badge-inner analytical" },
          h("span", { class: "vb-label" }, icon("frame", 13), "Analytical schematic"),
          h("strong", {
            text: isIfc ? "IFC mesh extent" : analysis ? "Example 4 frame" : "No analysis model",
          }),
          h("small", {
            text: isIfc
              ? "22,079-node tetrahedral mesh is not rendered · storey levels shown"
              : "Schematic frame from the validated benchmark, independent of the uploaded IFC",
          }),
        ),
      );
    }

    clear(this.viewerOverlay);
    if (state.modelLoading) {
      this.viewerOverlay.appendChild(
        h(
          "div",
          { class: "viewer-empty-card" },
          h("span", { class: "spinner" }),
          h("h3", { text: "Loading IFC" }),
          h("p", { text: "Downloading the stored file, parsing geometry and indexing GlobalIds." }),
        ),
      );
    } else if (state.viewerMode === "original" && !state.modelDetail) {
      this.viewerOverlay.appendChild(
        h(
          "div",
          { class: "viewer-empty-card" },
          icon("building", 28),
          h("h3", { text: "No IFC geometry loaded" }),
          h("p", {
            text: "Load the bundled verified reference IFC or upload your own file. The Example 4 benchmark is independent of any uploaded IFC.",
          }),
          button("Load verified sample", {
            variant: "primary",
            icon: "cube",
            onClick: () => this.loadSample(),
          }),
        ),
      );
    } else if (
      state.viewerMode === "analytical" &&
      analysis?.kind === "ifc_derived" &&
      !state.modelDetail
    ) {
      this.viewerOverlay.appendChild(
        h(
          "div",
          { class: "viewer-empty-card" },
          icon("building", 28),
          h("h3", { text: "IFC extent not available" }),
          h("p", { text: "Load the verified IFC to display its mesh-extent schematic and storey levels." }),
          button("Load verified sample", {
            variant: "primary",
            icon: "cube",
            onClick: () => this.loadSample(),
          }),
        ),
      );
    }

    this.viewerHint.textContent =
      state.viewerMode === "original"
        ? "Drag to orbit · scroll to zoom · click an element to inspect its IFC properties"
        : "Schematic view only · no element selection · not result colouring";
  }

  private renderNotice(state: Readonly<AppState>): void {
    clear(this.toastHost);
    const notice = state.notice;
    if (!notice) return;
    if (this.noticeTimer !== null) {
      window.clearTimeout(this.noticeTimer);
      this.noticeTimer = null;
    }
    const toast = h(
      "div",
      { class: `toast ${notice.kind}`, attrs: { role: notice.kind === "error" ? "alert" : "status" } },
      icon(notice.kind === "error" ? "alert" : notice.kind === "success" ? "check" : "info", 16),
      h(
        "div",
        { class: "toast-body" },
        h("p", { text: notice.text }),
        notice.detail ? h("small", { text: notice.detail }) : null,
      ),
      button("", {
        variant: "ghost",
        small: true,
        icon: "close",
        title: "Dismiss",
        onClick: () => this.dismissNotice(),
      }),
    );
    this.toastHost.appendChild(toast);
    if (notice.kind !== "error") {
      this.noticeTimer = window.setTimeout(() => this.dismissNotice(), 8000);
    }
  }

  // ------------------------------------------------------------------
  // AppActions
  // ------------------------------------------------------------------
  async refreshHealth(silent = false): Promise<void> {
    if (!silent) this.store.set({ healthLoading: true });
    try {
      const health = await api.health();
      this.store.set({ health, healthError: null, healthLoading: false });
    } catch (error) {
      this.store.set({
        health: null,
        healthError: this.describe(error),
        healthLoading: false,
      });
    }
  }

  async refreshModels(): Promise<void> {
    this.store.set({ modelsLoading: true });
    try {
      const response = await api.listModels();
      const state = this.store.state;
      const selected =
        state.selectedModelId && response.models.some((model) => model.model_id === state.selectedModelId)
          ? state.selectedModelId
          : state.selectedModelId;
      this.store.set({ models: response.models, modelsLoading: false });
      if (selected && !response.models.some((model) => model.model_id === selected)) {
        this.store.set({ selectedModelId: null, modelDetail: null, elementIndex: new Map() });
      }
    } catch (error) {
      this.store.set({ modelsLoading: false });
      this.store.notify(`Could not list stored IFC models: ${this.describe(error)}`, "error");
    }
  }

  async loadGroundMotions(): Promise<void> {
    try {
      const response = await api.groundMotions();
      this.store.set({ groundMotions: response.ground_motions });
      this.ensureGroundMotionSelection(this.store.state);
    } catch (error) {
      this.store.notify(`Could not load the ground-motion registry: ${this.describe(error)}`, "error");
    }
  }

  async refreshAnalysisModels(): Promise<void> {
    try {
      const response = await api.analysisModels(this.store.state.selectedModelId);
      const models = response.models;
      const state = this.store.state;
      let selected = state.selectedAnalysisId;
      if (!selected || !models.some((model) => model.id === selected)) {
        selected = models.find((model) => model.available)?.id ?? models[0]?.id ?? null;
      }
      this.store.set({ analysisModels: models, selectedAnalysisId: selected });
      this.ensureGroundMotionSelection(this.store.state);
      this.syncAnalyticalView();
    } catch (error) {
      this.store.notify(`Could not load the analysis-model registry: ${this.describe(error)}`, "error");
    }
  }

  async refreshJobs(): Promise<void> {
    try {
      const response = await api.listJobs(20);
      this.store.set({ recentJobs: response.jobs });
    } catch {
      // Job history is auxiliary; the main error surface is the job endpoint.
    }
  }

  async loadSample(): Promise<void> {
    if (this.store.state.modelLoading) return;
    this.store.set({ modelLoading: true });
    try {
      const detail = await api.loadSample();
      this.store.notify("Verified reference IFC registered and parsed.", "success");
      await this.refreshModels();
      await this.selectModel(detail.model.model_id);
    } catch (error) {
      this.store.set({ modelLoading: false });
      this.store.notify(`Could not load the verified sample: ${this.describe(error)}`, "error");
    }
  }

  async upload(file: File): Promise<void> {
    if (this.store.state.modelLoading) return;
    if (!file.name.toLowerCase().endsWith(".ifc")) {
      this.store.notify("Only .ifc files are accepted.", "error");
      return;
    }
    this.store.set({ modelLoading: true });
    this.store.notify(`Uploading ${file.name}…`, "info");
    try {
      const detail = await api.uploadIfc(file);
      await this.refreshModels();
      await this.selectModel(detail.model.model_id);
      this.store.notify(`${file.name} uploaded and parsed.`, "success");
    } catch (error) {
      this.store.set({ modelLoading: false });
      this.store.notify(`Upload failed: ${this.describe(error)}`, "error");
    }
  }

  async selectModel(modelId: string): Promise<void> {
    if (this.store.state.modelLoading && this.store.state.selectedModelId === modelId) return;
    this.store.set({
      selectedModelId: modelId,
      modelLoading: true,
      modelDetail: null,
      elementIndex: new Map(),
      selectedElement: null,
      selectedGlobalId: null,
    });
    try {
      const detail = await api.getModel(modelId);
      const elements = await api.getElements(modelId, 0, 20000);
      const index = new Map<string, ElementRow>();
      for (const element of elements.elements) index.set(element.global_id, element);
      this.store.set({ modelDetail: detail, elementIndex: index });
      await this.refreshAnalysisModels();

      try {
        const bytes = await api.getIfcBytes(modelId);
        await this.viewer.loadIfc(bytes, modelId, detail.model.filename);
        this.syncAnalyticalView();
      } catch (viewerError) {
        this.store.notify(
          `IFC metadata loaded, but the 3D geometry failed: ${this.describe(viewerError)}`,
          "error",
        );
      }
      this.store.set({ modelLoading: false });
    } catch (error) {
      this.store.set({ modelLoading: false });
      this.store.notify(`Could not load model ${modelId}: ${this.describe(error)}`, "error");
    }
  }

  async selectElement(globalId: string): Promise<void> {
    const state = this.store.state;
    if (!state.selectedModelId) return;
    const row = state.elementIndex.get(globalId);
    if (!row) {
      this.store.notify("The selected GlobalId is not in the extracted IFC element index.", "warning");
      return;
    }
    this.store.set({ selectedGlobalId: globalId, elementLoading: true, selectedElement: null });
    void this.viewer.highlightGuid(globalId);
    try {
      const detail = await api.getElement(state.selectedModelId, row.express_id);
      this.store.set({ selectedElement: detail, elementLoading: false });
    } catch (error) {
      this.store.set({ elementLoading: false });
      this.store.notify(`Could not read element ${globalId}: ${this.describe(error)}`, "error");
    }
  }

  clearSelection(): void {
    this.store.set({ selectedElement: null, selectedGlobalId: null, elementLoading: false });
    void this.viewer.resetHighlight();
  }

  selectAnalysisModel(analysisId: string): void {
    this.store.set({ selectedAnalysisId: analysisId });
    this.ensureGroundMotionSelection(this.store.state);
    this.syncAnalyticalView();
    if (this.store.state.viewerMode === "analytical") {
      window.setTimeout(() => this.viewer.fit(), 30);
    }
  }

  selectGroundMotion(groundMotionId: string): void {
    this.store.set({ selectedGroundMotionId: groundMotionId });
  }

  setViewerMode(mode: ViewerMode): void {
    if (mode === "original") this.viewer.setResponse(null);
    this.store.set({ viewerMode: mode });
    this.viewer.setMode(mode);
    this.syncAnalyticalView();
    if (!this.store.state.modelDetail && mode === "original") {
      // Keep the call-to-action overlay; the viewer is empty until a file loads.
    }
    window.setTimeout(() => this.viewer.fit(), 30);
  }

  fitView(): void {
    this.viewer.fit();
  }

  toggleGrid(): void {
    this.viewer.toggleGrid();
  }

  setResponseMode(metric: ResponseMetric | null): void {
    if (!metric) {
      this.viewer.setResponse(null);
      return;
    }
    const results = this.store.state.results;
    if (!results) {
      this.store.notify("Run or open a completed simulation first.", "warning");
      return;
    }
    const { scene, reason } = buildResponseScene(results, metric);
    if (!scene) {
      this.store.notify(reason ?? "This result cannot be shown in 3D.", "warning");
      return;
    }
    // The response belongs to the model that produced the results. Make sure the
    // analytical schematic shown in 3D is that model, not whatever was selected.
    const jobModelId = this.store.state.job?.analysis_model_id;
    if (
      jobModelId &&
      jobModelId !== this.store.state.selectedAnalysisId &&
      this.store.state.analysisModels.some((model) => model.id === jobModelId)
    ) {
      this.store.set({ selectedAnalysisId: jobModelId });
      this.ensureGroundMotionSelection(this.store.state);
    }
    if (this.store.state.viewerMode !== "analytical") {
      this.setViewerMode("analytical");
    } else {
      this.syncAnalyticalView();
    }
    this.viewer.setResponse(scene);
    window.setTimeout(() => this.viewer.fit(), 40);
  }

  setResponsePlayback(play: boolean): void {
    if (play) this.viewer.playResponse();
    else this.viewer.pauseResponse();
  }

  setResponseSpeed(speed: number): void {
    this.viewer.setResponseSpeed(speed);
  }

  setResponseProgress(fraction: number): void {
    this.viewer.setResponseProgress(fraction);
  }

  async runJob(): Promise<void> {
    const state = this.store.state;
    const analysis = state.analysisModels.find((model) => model.id === state.selectedAnalysisId);
    if (!analysis || !state.selectedGroundMotionId) {
      this.store.notify("Choose an analysis model and an enabled ground motion first.", "warning");
      return;
    }
    if (analysis.requires_verified_ifc && !state.modelDetail?.model.verified_reference_match) {
      this.store.notify("This analysis requires the verified reference IFC.", "warning");
      return;
    }
    this.store.set({ jobStarting: true });
    try {
      const job = await api.createJob({
        analysis_model_id: analysis.id,
        ground_motion_id: state.selectedGroundMotionId,
        ifc_model_id: analysis.kind === "ifc_derived" ? state.selectedModelId : null,
      });
      this.store.set({
        job,
        results: null,
        artifacts: [],
        logContent: {},
        jobStarting: false,
      });
      this.store.notify(`Simulation submitted: ${job.job_id}`, "info");
      void this.refreshJobs();
      this.startPolling(job.job_id);
    } catch (error) {
      this.store.set({ jobStarting: false });
      this.store.notify(`Could not start the simulation: ${this.describe(error)}`, "error");
    }
  }

  async loadJob(jobId: string): Promise<void> {
    this.stopPolling();
    try {
      const job = await api.getJob(jobId);
      this.store.set({ job, results: null, artifacts: [], logContent: {} });
      if (job.status === "completed") {
        await this.fetchResults(jobId, false);
      } else if (job.status === "running" || job.status === "queued") {
        this.startPolling(jobId);
      }
    } catch (error) {
      this.store.notify(`Could not open job ${jobId}: ${this.describe(error)}`, "error");
    }
  }

  async loadLog(which: "job" | "solver" | "traceback"): Promise<void> {
    const job = this.store.state.job;
    if (!job) return;
    this.store.set({ logLoading: which });
    try {
      const response = await api.getLog(job.job_id, which);
      const content = response.available
        ? response.content
        : `No ${which} log is available for this job.`;
      this.store.set({
        logContent: { ...this.store.state.logContent, [which]: content },
        logLoading: null,
      });
    } catch (error) {
      this.store.set({ logLoading: null });
      this.store.notify(`Could not load the ${which} log: ${this.describe(error)}`, "error");
    }
  }

  dismissNotice(): void {
    if (this.noticeTimer !== null) {
      window.clearTimeout(this.noticeTimer);
      this.noticeTimer = null;
    }
    this.store.set({ notice: null });
  }

  // ------------------------------------------------------------------
  // Internal
  // ------------------------------------------------------------------
  private ensureGroundMotionSelection(state: Readonly<AppState>): void {
    const analysis = state.analysisModels.find((model) => model.id === state.selectedAnalysisId);
    if (!analysis) return;
    const allowed = state.groundMotions.filter(
      (motion) => motion.enabled && analysis.ground_motion_ids.includes(motion.id),
    );
    const current = state.selectedGroundMotionId;
    if (!current || !allowed.some((motion) => motion.id === current)) {
      this.store.set({ selectedGroundMotionId: allowed[0]?.id ?? null });
    }
  }

  private syncAnalyticalView(): void {
    const state = this.store.state;
    if (state.viewerMode !== "analytical" || !this.viewer.isReady) return;
    const analysis = state.analysisModels.find((model) => model.id === state.selectedAnalysisId);
    if (!analysis?.analytical_geometry) {
      this.viewer.showAnalytical(null);
      return;
    }
    if (analysis.analytical_geometry.kind === "mesh_extent" && !state.modelDetail) {
      this.viewer.showAnalytical(null);
      return;
    }
    this.viewer.showAnalytical(
      analysis.analytical_geometry,
      state.modelDetail?.metadata.storeys ?? [],
    );
  }

  private startPolling(jobId: string): void {
    this.stopPolling();
    const tick = async () => {
      try {
        const job = await api.getJob(jobId);
        this.store.set({ job });
        if (job.status === "completed") {
          this.pollHandle = null;
          await this.fetchResults(jobId, true);
          void this.refreshJobs();
          return;
        }
        if (job.status === "failed") {
          this.pollHandle = null;
          this.store.notify(
            `Simulation failed: ${job.error?.message ?? job.message}`,
            "error",
            job.error?.hint,
          );
          void this.refreshJobs();
          return;
        }
      } catch (error) {
        this.store.notify(`Job polling failed: ${this.describe(error)}`, "warning");
      }
      this.pollHandle = window.setTimeout(tick, 1500);
    };
    this.pollHandle = window.setTimeout(tick, 700);
  }

  private stopPolling(): void {
    if (this.pollHandle !== null) {
      window.clearTimeout(this.pollHandle);
      this.pollHandle = null;
    }
  }

  private async fetchResults(jobId: string, retry: boolean): Promise<void> {
    const attempts = retry ? 6 : 1;
    let lastError: unknown = null;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        const results = await api.getResults(jobId);
        let artifacts: Awaited<ReturnType<typeof api.getArtifacts>>["artifacts"] = [];
        try {
          const response = await api.getArtifacts(jobId);
          artifacts = response.artifacts;
        } catch {
          artifacts = [];
        }
        this.viewer.setResponse(null);
        this.store.set({ results, artifacts });
        this.resultsPanel?.onNewResults();
        this.store.notify("Simulation results loaded.", "success");
        return;
      } catch (error) {
        lastError = error;
        if (error instanceof ApiError && error.status === 409 && attempt < attempts - 1) {
          await this.sleep(900);
          continue;
        }
        break;
      }
    }
    this.store.notify(
      `Results are not available yet: ${this.describe(lastError)}`,
      "warning",
      "The job may still be finalizing. Open it again from Recent runs, or inspect the logs.",
    );
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  private describe(error: unknown): string {
    if (error instanceof ApiError) return error.message;
    if (error instanceof Error) return error.message;
    return String(error);
  }
}
