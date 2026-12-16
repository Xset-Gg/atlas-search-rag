"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Ban, Search as SearchIcon, SlidersHorizontal } from "lucide-react";
import { useState, type FormEvent } from "react";
import PreviewDrawer from "@/components/PreviewDrawer";
import { Button, EmptyState, ErrorState, Panel, SectionTitle, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { formatMs, highlightSegments, pageLabel } from "@/lib/format";
import { recordRecentSearch } from "@/lib/recent-searches";
import type { SearchResponse } from "@/lib/types";

const MODES = [
  { value: "hybrid", label: "Hybrid", hint: "BM25 keyword + dense vectors, fused and reranked" },
  { value: "keyword", label: "Keyword", hint: "BM25 only" },
  { value: "semantic", label: "Semantic", hint: "Dense vectors only" },
] as const;

interface OpenSource {
  documentId: string;
  chunkId: number;
}

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<(typeof MODES)[number]["value"]>("hybrid");
  const [topK, setTopK] = useState(5);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [source, setSource] = useState<OpenSource | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      setResponse(await api.search({ query: trimmed, mode, top_k: topK }));
      setSubmittedQuery(trimmed);
      try {
        recordRecentSearch(trimmed);
        setHistoryError(null);
      } catch (historyErr) {
        setHistoryError(historyErr instanceof Error ? historyErr.message : "Could not save recent search history.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1320px] space-y-6">
      <SectionTitle title="Passage search" subtitle="Search your indexed sources with hybrid, keyword, or semantic retrieval—and inspect why each passage ranked." />

      <Panel className="surface-card overflow-hidden rounded-[22px] p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div><p className="eyebrow mb-1">RETRIEVAL WORKBENCH</p><p className="text-xs text-slate-500">Choose a search strategy and relevance depth.</p></div>
          <span className="hidden items-center gap-1.5 rounded-full border border-sky-300/10 bg-sky-300/[0.035] px-2.5 py-1 text-[10px] text-sky-100/70 sm:inline-flex"><span className="h-1 w-1 rounded-full bg-sky-200" /> LIVE INDEX</span>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-3 lg:flex-row">
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-200/70" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search your documents, e.g. “reorder point for forklift battery”"
              className="w-full !rounded-xl !border-white/[0.09] !bg-[#090d18]/65 !py-3 !pl-11"
              maxLength={1000}
              aria-label="Search query"
            />
          </div>
          <div className="flex gap-3">
            <select value={mode} onChange={(event) => setMode(event.target.value as typeof mode)} aria-label="Search mode" title={MODES.find((m) => m.value === mode)?.hint}>
              {MODES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select value={topK} onChange={(event) => setTopK(Number(event.target.value))} aria-label="Number of results">
              {[3, 5, 10, 15, 20].map((value) => (
                <option key={value} value={value}>
                  Top {value}
                </option>
              ))}
            </select>
            <Button type="submit" variant="primary" disabled={loading || !query.trim()}>
              <SearchIcon className="h-4 w-4" /> {loading ? "Searching…" : "Search"}
            </Button>
          </div>
        </form>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.055] pt-3">
          <p className="flex items-center gap-2 text-xs text-slate-500"><SlidersHorizontal className="h-3.5 w-3.5 text-violet-200/70" />{MODES.find((m) => m.value === mode)?.hint}</p>
          <span className="font-mono text-[9px] tracking-[0.12em] text-slate-600">BM25 + DENSE + RRF</span>
        </div>
      </Panel>

      {error && <ErrorState message={error} onRetry={() => submit()} />}
      {historyError && <p className="text-xs text-amber-300">{historyError}</p>}

      {loading && (
        <div className="space-y-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-28" />
          ))}
        </div>
      )}

      {!loading && response && (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.065] bg-white/[0.018] px-4 py-3">
            <div className="min-w-0"><p className="eyebrow mb-1">SEARCH RESULTS</p><p className="truncate text-sm text-slate-200">{response.results.length} passage{response.results.length === 1 ? "" : "s"} <span className="text-slate-500">for</span> <span className="text-violet-100">“{submittedQuery}”</span></p></div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[10px] text-slate-500">
              <span><strong className="font-medium text-slate-300">{formatMs(response.latency_ms)}</strong> latency</span>
              <span><strong className="font-medium text-slate-300">{response.candidates}</strong> candidates</span>
              <span title={response.embedder}><strong className="font-medium text-slate-300">{response.embedder}</strong> embedder</span>
              <span title={response.reranker}><strong className="font-medium text-slate-300">{response.reranker}</strong> reranker</span>
              <span><strong className="font-medium text-slate-300">{response.min_relevance.toFixed(2)}</strong> relevance gate</span>
            </div>
          </div>

          {response.refused && (
            <Panel className="flex items-start gap-3 border-amber-400/20 bg-amber-400/5 p-4">
              <Ban className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <p className="text-sm text-amber-100">
                No passage reached the relevance threshold, so your documents don’t support an answer to this query. Try different
                wording, or upload a document that covers the topic.
              </p>
            </Panel>
          )}

          {response.results.length === 0 && !response.refused && (
            <EmptyState title="No matches" description="Nothing in the indexed documents matched these terms." />
          )}

          <AnimatePresence initial={false}>
            {response.results.map((hit, index) => (
              <motion.div
                key={`${hit.chunk_id}-${hit.rank}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.04 }}
              >
                <Panel className="surface-card group overflow-hidden rounded-[20px] p-5 transition hover:-translate-y-0.5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-200/[0.13] bg-gradient-to-br from-violet-300/[0.12] to-blue-300/[0.06] font-mono text-xs font-semibold text-violet-100">
                        {hit.rank}
                      </span>
                      <div>
                        <p className="text-sm font-medium text-white">{hit.filename}</p>
                        <p className="mt-0.5 text-[10px] uppercase tracking-[0.1em] text-slate-500">
                          {pageLabel(hit.page)} · chunk {hit.chunk_index + 1}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <ScoreChip label="relevance" value={hit.scores.relevance.toFixed(3)} strong />
                      <ScoreChip label="bm25" value={hit.scores.bm25.toFixed(2)} />
                      <ScoreChip label="dense" value={hit.scores.dense.toFixed(3)} />
                      <ScoreChip label="rrf" value={hit.scores.rrf.toFixed(4)} />
                    </div>
                  </div>
                  <p className="mt-5 border-l border-violet-300/20 pl-4 whitespace-pre-line text-[13px] leading-[1.8] text-slate-300">
                    {highlightSegments(hit.snippet, submittedQuery).map((segment, i) =>
                      segment.match ? (
                        <mark key={i} className="rounded bg-amber-300/25 px-0.5 text-amber-100">
                          {segment.text}
                        </mark>
                      ) : (
                        <span key={i}>{segment.text}</span>
                      ),
                    )}
                  </p>
                  <div className="mt-4 flex justify-end">
                    <Button variant="ghost" onClick={() => setSource({ documentId: hit.document_id, chunkId: hit.chunk_id })}>
                      Open full context →
                    </Button>
                  </div>
                </Panel>
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      )}

      {!loading && !response && !error && (
        <Panel>
          <EmptyState
            icon={SearchIcon}
            title="Ready when you are"
            description="Hybrid search combines keyword matching with vector similarity, then reranks the best candidates. Each result shows the scores behind it."
          />
        </Panel>
      )}

      <PreviewDrawer
        documentId={source?.documentId ?? null}
        highlightChunkId={source?.chunkId ?? null}
        highlightQuery={submittedQuery}
        onClose={() => setSource(null)}
      />
    </div>
  );
}

function ScoreChip({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <span
      className={`rounded-lg px-2 py-1 font-mono ring-1 ${
        strong ? "bg-accent/15 text-accent-soft ring-accent/30" : "bg-white/[0.04] text-slate-400 ring-white/10"
      }`}
    >
      {label} {value}
    </span>
  );
}
