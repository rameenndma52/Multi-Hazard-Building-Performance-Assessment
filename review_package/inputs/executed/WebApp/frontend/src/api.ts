import type {
  AnalysisModel,
  ElementDetail,
  ElementRow,
  GroundMotion,
  Health,
  JobRecord,
  ModelDetail,
  ModelSummary,
  ResultsPayload,
  Artifact,
} from "./types";

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

function describeDetail(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const detail = (payload as { detail?: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (item && typeof item === "object") {
          const record = item as Record<string, unknown>;
          const loc = Array.isArray(record.loc) ? record.loc.join(".") : "";
          return `${loc ? loc + ": " : ""}${String(record.msg ?? "")}`;
        }
        return String(item);
      })
      .join("; ");
  }
  if (detail && typeof detail === "object") return JSON.stringify(detail);
  return "";
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    throw new ApiError(0, `Backend unreachable at ${path}. Is the FastAPI server running on port 8000?`);
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }

  if (!response.ok) {
    const detail = describeDetail(payload);
    const fallback =
      typeof payload === "string" && payload.trim()
        ? payload.trim().slice(0, 400)
        : `HTTP ${response.status} ${response.statusText}`;
    throw new ApiError(response.status, detail || fallback, payload);
  }
  return payload as T;
}

function jsonInit(body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export const api = {
  health(): Promise<Health> {
    return request<Health>("/api/health");
  },

  analysisModels(ifcModelId?: string | null): Promise<{ models: AnalysisModel[] }> {
    const query = ifcModelId ? `?ifc_model_id=${encodeURIComponent(ifcModelId)}` : "";
    return request(`/api/analysis-models${query}`);
  },

  groundMotions(): Promise<{ ground_motions: GroundMotion[] }> {
    return request("/api/ground-motions");
  },

  listModels(): Promise<{ models: ModelSummary[]; count: number }> {
    return request("/api/ifc/models");
  },

  getModel(modelId: string): Promise<ModelDetail> {
    return request(`/api/ifc/models/${encodeURIComponent(modelId)}`);
  },

  getElements(
    modelId: string,
    offset = 0,
    limit = 20000,
  ): Promise<{ elements: ElementRow[]; element_count: number }> {
    return request(
      `/api/ifc/models/${encodeURIComponent(modelId)}/elements?offset=${offset}&limit=${limit}`,
    );
  },

  getElement(modelId: string, expressId: number): Promise<ElementDetail> {
    return request(
      `/api/ifc/models/${encodeURIComponent(modelId)}/elements/${encodeURIComponent(String(expressId))}`,
    );
  },

  async getIfcBytes(modelId: string): Promise<Uint8Array> {
    const response = await fetch(`/api/ifc/models/${encodeURIComponent(modelId)}/file`);
    if (!response.ok) {
      throw new ApiError(response.status, `Could not download the stored IFC (HTTP ${response.status}).`);
    }
    return new Uint8Array(await response.arrayBuffer());
  },

  async uploadIfc(file: File): Promise<ModelDetail> {
    const form = new FormData();
    form.append("file", file, file.name);
    return request<ModelDetail>("/api/ifc/upload", { method: "POST", body: form });
  },

  loadSample(): Promise<ModelDetail> {
    return request<ModelDetail>("/api/ifc/sample", { method: "POST" });
  },

  createJob(payload: {
    analysis_model_id: string;
    ground_motion_id: string;
    ifc_model_id?: string | null;
  }): Promise<JobRecord> {
    return request<JobRecord>("/api/jobs", jsonInit(payload));
  },

  getJob(jobId: string): Promise<JobRecord> {
    return request(`/api/jobs/${encodeURIComponent(jobId)}`);
  },

  listJobs(limit = 20): Promise<{ jobs: JobRecord[]; count: number }> {
    return request(`/api/jobs?limit=${limit}`);
  },

  getResults(jobId: string): Promise<ResultsPayload> {
    return request(`/api/jobs/${encodeURIComponent(jobId)}/results`);
  },

  getArtifacts(
    jobId: string,
  ): Promise<{ job_id: string; artifacts: Artifact[]; artifacts_dir?: string; results?: unknown }> {
    return request(`/api/jobs/${encodeURIComponent(jobId)}/artifacts`);
  },

  getLog(
    jobId: string,
    which: "job" | "solver" | "traceback" = "job",
  ): Promise<{ name: string; available: boolean; content: string; bytes?: number }> {
    return request(`/api/jobs/${encodeURIComponent(jobId)}/log?which=${which}`);
  },
};

export function artifactUrl(jobId: string, filename: string): string {
  return `/api/jobs/${encodeURIComponent(jobId)}/artifacts/${encodeURIComponent(filename)}`;
}

export function resultsCsvUrl(jobId: string): string {
  return `/api/jobs/${encodeURIComponent(jobId)}/results/csv`;
}
