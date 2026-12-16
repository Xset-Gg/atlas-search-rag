import type {
  AnalyticsReport,
  ChunkPreview,
  ConversationDetail,
  ConversationRow,
  DocumentRow,
  EvalCase,
  EvalRun,
  Health,
  JobRow,
  LogEntry,
  SearchResponse,
  Stats,
  UploadResult,
  ChatMessage,
} from "./types";

export const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function describeDetail(detail: unknown, status: number): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => (typeof item === "object" && item && "msg" in item ? String((item as { msg: unknown }).msg) : String(item)))
      .join("; ");
  }
  return `Request failed (HTTP ${status})`;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      cache: "no-store",
      headers: init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json", ...init.headers } : init.headers,
    });
  } catch {
    throw new ApiError(`Cannot reach the backend at ${API_BASE}. Start it with start.ps1 and try again.`, 0);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(describeDetail(data?.detail, response.status), response.status);
  }
  return data as T;
}

const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export const api = {
  health: () => request<Health>("/health"),
  stats: () => request<Stats>("/stats"),
  analytics: (days: number) => request<AnalyticsReport>(`/analytics?days=${days}`),

  documents: () => request<{ documents: DocumentRow[] }>("/documents"),
  documentDetail: (id: string) => request<{ document: DocumentRow; jobs: JobRow[] }>(`/documents/${id}`),
  preview: (id: string, limit = 300) =>
    request<{ document: DocumentRow; chunks: ChunkPreview[]; truncated: boolean }>(`/documents/${id}/preview?limit=${limit}`),
  deleteDocument: (id: string) => request<{ deleted: boolean; chunks_removed: number }>(`/documents/${id}`, { method: "DELETE" }),
  async upload(files: File[]): Promise<UploadResult> {
    const form = new FormData();
    files.forEach((file) => form.append("files", file));
    let response: Response;
    try {
      response = await fetch(`${API_BASE}/documents`, { method: "POST", body: form, cache: "no-store" });
    } catch {
      throw new ApiError(`Cannot reach the backend at ${API_BASE}.`, 0);
    }
    const data = (await response.json().catch(() => null)) as UploadResult | { detail?: unknown } | null;
    if (data && "accepted" in data) return data;
    throw new ApiError(describeDetail((data as { detail?: unknown } | null)?.detail, response.status), response.status);
  },

  search: (body: { query: string; top_k?: number; mode?: "hybrid" | "keyword" | "semantic" }) =>
    request<SearchResponse>("/search", json(body)),

  conversations: () => request<{ conversations: ConversationRow[] }>("/conversations"),
  createConversation: () => request<ConversationRow>("/conversations", json({})),
  conversation: (id: string) => request<ConversationDetail>(`/conversations/${id}`),
  deleteConversation: (id: string) => request<{ deleted: boolean }>(`/conversations/${id}`, { method: "DELETE" }),
  sendMessage: (id: string, content: string) =>
    request<{ user_message: ChatMessage; assistant_message: ChatMessage; llm_error: string | null }>(
      `/conversations/${id}/messages`,
      json({ content }),
    ),

  jobs: (limit = 100) => request<{ jobs: JobRow[] }>(`/jobs?limit=${limit}`),
  logs: (level?: string) => request<{ logs: LogEntry[] }>(`/logs?limit=300${level ? `&level=${level}` : ""}`),

  evalCases: () => request<{ cases: EvalCase[] }>("/evaluation/cases"),
  createEvalCase: (body: { query: string; expected_document_id?: string | null; expect_refusal: boolean }) =>
    request<EvalCase>("/evaluation/cases", json(body)),
  deleteEvalCase: (id: string) => request<{ deleted: boolean }>(`/evaluation/cases/${id}`, { method: "DELETE" }),
  runEvaluation: () => request<EvalRun>("/evaluation/run", { method: "POST" }),
  evalRuns: () => request<{ runs: EvalRun[] }>("/evaluation/runs?limit=10"),
};
