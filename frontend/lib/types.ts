export type DocumentStatus = "queued" | "processing" | "ready" | "failed";
export type FileType = "pdf" | "docx" | "txt" | "csv";

export interface DocumentRow {
  id: string;
  filename: string;
  file_type: FileType;
  size_bytes: number;
  sha256: string;
  status: DocumentStatus;
  error: string | null;
  page_count: number;
  chunk_count: number;
  word_count: number;
  created_at: string;
  updated_at: string;
}

export interface JobRow {
  id: string;
  document_id: string | null;
  filename: string | null;
  kind: string;
  status: "queued" | "running" | "succeeded" | "failed";
  progress: number;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
}

export interface LogEntry {
  seq: number;
  job_id: string | null;
  document_id: string | null;
  level: "debug" | "info" | "warning" | "error";
  message: string;
  created_at: string;
}

export interface ChunkPreview {
  id: number;
  chunk_index: number;
  page: number | null;
  text: string;
  word_count: number;
}

export interface SearchHit {
  rank: number;
  chunk_id: number;
  document_id: string;
  filename: string;
  page: number | null;
  chunk_index: number;
  snippet: string;
  scores: { relevance: number; bm25: number; dense: number; rrf: number };
}

export interface SearchResponse {
  query: string;
  mode: "hybrid" | "keyword" | "semantic";
  refused: boolean;
  min_relevance: number;
  latency_ms: number;
  candidates: number;
  embedder: string;
  reranker: string;
  results: SearchHit[];
}

export interface Citation {
  number: number;
  chunk_id: number;
  document_id: string;
  filename: string;
  page: number | null;
  chunk_index: number;
  snippet: string;
  relevance: number;
}

export type AnswerMode = "extractive" | "llm" | "refusal";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  answer_mode: AnswerMode | null;
  model: string | null;
  refused: boolean;
  partial: boolean;
  citations: Citation[];
  latency_ms: number | null;
  created_at: string;
}

export interface ConversationRow {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface ConversationDetail extends ConversationRow {
  messages: ChatMessage[];
}

export interface Health {
  status: string;
  version: string;
  embedding: { requested: string; active: string; dim: number; fallback_reason: string | null };
  reranker: { requested: string; active: string; fallback_reason: string | null };
  answer_modes: { extractive: boolean; llm: boolean; llm_model: string | null };
  limits: { max_upload_mb: number; allowed_extensions: string[]; min_relevance: number; top_k: number };
}

export interface Overview {
  documents: { total: number; bytes: number; queued: number; processing: number; ready: number; failed: number };
  index: { chunks: number; words: number };
  conversations: number;
  messages: number;
  queries: {
    total: number;
    refused: number;
    refusal_rate: number | null;
    avg_latency_ms: number | null;
    p95_latency_ms: number | null;
    avg_relevance: number | null;
  };
  processing_errors: number;
  active_jobs: number;
}

export interface DailyPoint {
  date: string;
  queries: number;
  refused: number;
  avg_latency_ms: number | null;
}

export interface EvalRun {
  id: string;
  created_at: string;
  total_cases: number;
  answerable_cases: number;
  refusal_cases: number;
  hit_rate: number | null;
  mrr: number | null;
  refusal_accuracy: number | null;
  avg_latency_ms: number;
  details: EvalDetail[];
}

export interface EvalDetail {
  case_id: string;
  query: string;
  expect_refusal: boolean;
  refused: boolean;
  top_relevance: number;
  latency_ms: number;
  top_documents: string[];
  rank: number | null;
  expected_filename?: string | null;
  passed: boolean;
}

export interface EvalCase {
  id: string;
  query: string;
  expected_document_id: string | null;
  expected_filename: string | null;
  expect_refusal: boolean;
  created_at: string;
}

export interface Stats {
  overview: Overview;
  daily: DailyPoint[];
  recent_documents: JobRow[];
  latest_evaluation: EvalRun | null;
}

export interface AnalyticsReport {
  overview: Overview;
  daily: DailyPoint[];
  breakdowns: {
    documents_by_type: { file_type: string; n: number; chunks: number }[];
    top_documents: { id: string; filename: string; chunk_count: number; word_count: number }[];
    top_queries: { query: string; n: number; refused: number }[];
    query_modes: { mode: string; n: number }[];
  };
}

export interface UploadResult {
  accepted: DocumentRow[];
  rejected: { filename: string; reason: string }[];
}
