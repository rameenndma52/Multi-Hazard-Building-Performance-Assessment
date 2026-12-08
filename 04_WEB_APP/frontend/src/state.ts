import type { ResponseMetric } from "./response";
import type {
  AnalysisModel,
  Artifact,
  ElementDetail,
  ElementRow,
  GroundMotion,
  Health,
  JobRecord,
  ModelDetail,
  ModelSummary,
  ResultsPayload,
} from "./types";

export type ViewerMode = "original" | "analytical";
export type NoticeKind = "info" | "success" | "warning" | "error";

export interface Notice {
  kind: NoticeKind;
  text: string;
  detail?: string;
}

export interface AppState {
  health: Health | null;
  healthError: string | null;
  healthLoading: boolean;

  models: ModelSummary[];
  selectedModelId: string | null;
  modelDetail: ModelDetail | null;
  elementIndex: Map<string, ElementRow>;
  modelLoading: boolean;

  analysisModels: AnalysisModel[];
  groundMotions: GroundMotion[];
  selectedAnalysisId: string | null;
  selectedGroundMotionId: string | null;

  selectedElement: ElementDetail | null;
  selectedGlobalId: string | null;
  elementLoading: boolean;

  job: JobRecord | null;
  recentJobs: JobRecord[];
  results: ResultsPayload | null;
  artifacts: Artifact[];
  logContent: Record<string, string>;
  logLoading: string | null;

  modelsLoading: boolean;
  jobStarting: boolean;
  viewerMode: ViewerMode;
  viewerReady: boolean;
  notice: Notice | null;
}

export function createInitialState(): AppState {
  return {
    health: null,
    healthError: null,
    healthLoading: true,

    models: [],
    selectedModelId: null,
    modelDetail: null,
    elementIndex: new Map<string, ElementRow>(),
    modelLoading: false,

    analysisModels: [],
    groundMotions: [],
    selectedAnalysisId: null,
    selectedGroundMotionId: null,

    selectedElement: null,
    selectedGlobalId: null,
    elementLoading: false,

    job: null,
    recentJobs: [],
    results: null,
    artifacts: [],
    logContent: {},
    logLoading: null,

    modelsLoading: false,
    jobStarting: false,
    viewerMode: "original",
    viewerReady: false,
    notice: null,
  };
}

export interface AppActions {
  loadSample(): void;
  upload(file: File): void;
  refreshModels(): void;
  selectModel(modelId: string): void;
  selectAnalysisModel(analysisId: string): void;
  selectGroundMotion(groundMotionId: string): void;
  runJob(): void;
  selectElement(globalId: string): void;
  clearSelection(): void;
  setViewerMode(mode: ViewerMode): void;
  fitView(): void;
  toggleGrid(): void;
  setResponseMode(metric: ResponseMetric | null): void;
  setResponsePlayback(play: boolean): void;
  setResponseSpeed(speed: number): void;
  setResponseProgress(fraction: number): void;
  loadJob(jobId: string): void;
  refreshJobs(): void;
  loadLog(which: "job" | "solver" | "traceback"): void;
  dismissNotice(): void;
}

export type StoreListener = (
  state: Readonly<AppState>,
  changed: Set<keyof AppState>,
) => void;

export class Store {
  private _state: AppState = createInitialState();
  private listeners = new Set<StoreListener>();

  get state(): Readonly<AppState> {
    return this._state;
  }

  set(patch: Partial<AppState>): void {
    const changed = new Set<keyof AppState>();
    for (const key of Object.keys(patch) as (keyof AppState)[]) {
      const value = patch[key];
      if (value !== undefined && this._state[key] !== value) {
        (this._state as unknown as Record<string, unknown>)[key] = value;
        changed.add(key);
      }
    }
    if (changed.size === 0) return;
    for (const listener of this.listeners) listener(this._state, changed);
  }

  subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(text: string, kind: NoticeKind = "info", detail?: string): void {
    this.set({ notice: { kind, text, detail } });
  }
}

export function isIfcModel(model: AnalysisModel | null | undefined): boolean {
  return model?.kind === "ifc_derived";
}
