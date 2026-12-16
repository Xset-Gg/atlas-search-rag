"use client";

import { AnimatePresence, motion } from "framer-motion";
import { FileText, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { api } from "@/lib/api";
import { usePolling } from "@/lib/hooks";
import { formatBytes, highlightSegments, pageLabel } from "@/lib/format";
import { EmptyState, ErrorState, LoadingState, StatusPill } from "./ui";

interface PreviewDrawerProps {
  documentId: string | null;
  highlightChunkId?: number | null;
  highlightQuery?: string;
  onClose: () => void;
}

/** Right-hand drawer showing a document's extracted chunks. A cited chunk is highlighted and scrolled into view. */
export default function PreviewDrawer({ documentId, highlightChunkId, highlightQuery = "", onClose }: PreviewDrawerProps) {
  const preview = usePolling(
    () => (documentId ? api.preview(documentId) : Promise.resolve(null)),
    null,
  );
  const highlightRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (documentId) preview.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId]);

  useEffect(() => {
    if (!highlightChunkId || !preview.data) return;
    const timer = setTimeout(() => highlightRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 250);
    return () => clearTimeout(timer);
  }, [highlightChunkId, preview.data]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <AnimatePresence>
      {documentId && (
        <div className="fixed inset-0 z-50">
          <motion.div
            className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.aside
            role="dialog"
            aria-label="Document preview"
            className="absolute inset-y-0 right-0 flex w-full max-w-2xl flex-col border-l border-white/[0.08] bg-ink-900 shadow-2xl"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 300, damping: 34 }}
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] p-5">
              <div className="min-w-0">
                <p className="text-xs uppercase tracking-wider text-slate-500">Document preview</p>
                <h2 className="mt-1 flex items-center gap-2 truncate text-lg font-semibold text-white">
                  <FileText className="h-4 w-4 shrink-0 text-accent-soft" />
                  <span className="truncate">{preview.data?.document.filename ?? "Loading…"}</span>
                </h2>
                {preview.data && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <StatusPill status={preview.data.document.status} />
                    <span>{preview.data.document.file_type.toUpperCase()}</span>
                    <span>·</span>
                    <span>{formatBytes(preview.data.document.size_bytes)}</span>
                    <span>·</span>
                    <span>{preview.data.document.chunk_count} chunks</span>
                    <span>·</span>
                    <span>{preview.data.document.word_count.toLocaleString()} words</span>
                  </div>
                )}
              </div>
              <button onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white" aria-label="Close preview">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {preview.loading && !preview.data && <LoadingState label="Loading chunks…" />}
              {preview.error && <ErrorState message={preview.error} onRetry={preview.refresh} />}
              {preview.data && preview.data.document.status !== "ready" && (
                <p className="mb-4 rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-200">
                  This document is still {preview.data.document.status}. Chunks appear once processing completes.
                  {preview.data.document.error ? ` Error: ${preview.data.document.error}` : ""}
                </p>
              )}
              {preview.data && preview.data.chunks.length === 0 && preview.data.document.status === "ready" && (
                <EmptyState title="No chunks" description="This document produced no extractable text." />
              )}
              <div className="space-y-3">
                {preview.data?.chunks.map((chunk) => {
                  const highlighted = chunk.id === highlightChunkId;
                  return (
                    <div
                      key={chunk.id}
                      ref={highlighted ? highlightRef : undefined}
                      className={`rounded-xl border p-4 transition ${
                        highlighted
                          ? "border-accent/60 bg-accent/10 shadow-glow"
                          : "border-white/[0.06] bg-white/[0.02]"
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
                        <span>
                          Chunk {chunk.chunk_index + 1} · {pageLabel(chunk.page)} · {chunk.word_count} words
                        </span>
                        {highlighted && <span className="font-medium text-accent-soft">Cited</span>}
                      </div>
                      <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">
                        {highlightSegments(chunk.text, highlightQuery).map((segment, index) =>
                          segment.match ? (
                            <mark key={index} className="rounded bg-amber-300/25 px-0.5 text-amber-100">
                              {segment.text}
                            </mark>
                          ) : (
                            <span key={index}>{segment.text}</span>
                          ),
                        )}
                      </p>
                    </div>
                  );
                })}
              </div>
              {preview.data?.truncated && (
                <p className="mt-4 text-center text-xs text-slate-500">Showing the first 300 chunks.</p>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
