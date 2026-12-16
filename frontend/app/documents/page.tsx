"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, CloudUpload, Eye, FileText, Grid2X2, List, Loader2, Search, Trash2, XCircle } from "lucide-react";
import { useCallback, useMemo, useState, type DragEvent } from "react";
import PreviewDrawer from "@/components/PreviewDrawer";
import { Button, EmptyState, ErrorState, LoadingState, Panel, SectionTitle, StatusPill } from "@/components/ui";
import { api } from "@/lib/api";
import { formatBytes, formatDateTime, formatNumber } from "@/lib/format";
import { usePolling } from "@/lib/hooks";
import type { UploadResult } from "@/lib/types";

const ACCEPT = ".pdf,.docx,.txt,.csv";

export default function DocumentsPage() {
  // Poll every few seconds so processing progress appears without a manual refresh.
  const documents = usePolling(api.documents, 3000);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [view, setView] = useState<"grid" | "list">("list");

  const handleFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setUploading(true);
      setUploadResult(null);
      setUploadError(null);
      try {
        setUploadResult(await api.upload(files));
        documents.refresh();
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : "Upload failed");
      } finally {
        setUploading(false);
      }
    },
    [documents],
  );

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (!uploading) handleFiles(Array.from(event.dataTransfer.files));
  };

  const remove = async (id: string) => {
    setDeleting(id);
    setActionError(null);
    try {
      await api.deleteDocument(id);
      setConfirmId(null);
      if (previewId === id) setPreviewId(null);
      documents.refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeleting(null);
    }
  };

  const rows = documents.data?.documents ?? [];
  const filteredRows = useMemo(
    () => rows.filter((doc) =>
      doc.filename.toLowerCase().includes(filter.trim().toLowerCase()) &&
      (statusFilter === "all" || doc.status === statusFilter),
    ),
    [rows, filter, statusFilter],
  );

  return (
    <div className="space-y-6">
      <SectionTitle
        title="Document library"
        subtitle="A clear view of every source in your knowledge base, from upload through indexing."
      />

      <motion.div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        animate={{ scale: dragging ? 1.012 : 1, borderColor: dragging ? "rgba(182,154,255,0.8)" : "rgba(255,255,255,0.12)" }}
        transition={{ type: "spring", stiffness: 280, damping: 22 }}
        className={`group relative isolate overflow-hidden rounded-[24px] border border-dashed bg-[linear-gradient(145deg,rgba(17,22,41,0.82),rgba(12,16,29,0.88))] p-8 text-center transition ${
          dragging ? "shadow-[0_0_0_4px_rgba(182,154,255,0.08),0_24px_70px_rgba(94,71,190,0.2)]" : "hover:border-violet-200/30 hover:shadow-[0_24px_70px_rgba(0,0,0,0.2)]"
        }`}
      >
        <div className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-500 group-hover:opacity-100" style={{ backgroundImage: "radial-gradient(circle at 50% 0%, rgba(139,92,246,.13), transparent 56%)" }} />
        <div className="absolute right-5 top-5 hidden items-center gap-1.5 rounded-full border border-white/[0.07] bg-black/10 px-2.5 py-1 text-[9px] uppercase tracking-[0.13em] text-slate-500 sm:flex"><span className="h-1 w-1 rounded-full bg-violet-300" />Secure local indexing</div>
        <input
          id="file-input"
          type="file"
          multiple
          accept={ACCEPT}
          className="sr-only"
          disabled={uploading}
          onChange={(event) => {
            handleFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
        <motion.div whileHover={uploading ? undefined : { y: -4, rotate: -3 }} transition={{ type: "spring", stiffness: 280, damping: 16 }} className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-[18px] border border-violet-200/20 bg-gradient-to-br from-violet-300/20 via-indigo-300/10 to-sky-300/10 text-violet-100 shadow-[0_14px_38px_rgba(112,83,220,0.22)]">
          <span className="absolute inset-[-5px] rounded-[22px] border border-violet-200/[0.08]" />
          {uploading ? <Loader2 className="h-5 w-5 animate-spin text-white" /> : <CloudUpload className="h-5 w-5 text-violet-100" />}
        </motion.div>
        <p className="eyebrow mt-5">ADD TO YOUR KNOWLEDGE BASE</p>
        <p className="mt-2 text-base font-medium tracking-tight text-white">{uploading ? "Uploading your documents…" : "Drop your sources. Start discovering."}</p>
        <p className="mt-1 text-xs text-slate-500">PDF, DOCX, TXT, or CSV <span className="px-1.5 text-slate-700">/</span> up to 25 MB per file <span className="px-1.5 text-slate-700">/</span> 20 files per upload</p>
        <label htmlFor="file-input" className="mt-5 inline-block">
          <span className={`inline-flex cursor-pointer items-center gap-2 rounded-xl bg-white/[0.06] px-4 py-2 text-sm font-medium text-white ring-1 ring-white/10 hover:bg-white/[0.1] ${uploading ? "pointer-events-none opacity-50" : ""}`}>
            Choose files
          </span>
        </label>
      </motion.div>

      <AnimatePresence>
        {uploadResult && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <Panel className="space-y-2 p-4 text-sm">
              {uploadResult.accepted.map((doc) => (
                <p key={doc.id} className="flex items-center gap-2 text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" /> Queued “{doc.filename}” for processing
                </p>
              ))}
              {uploadResult.rejected.map((item) => (
                <p key={`${item.filename}-${item.reason}`} className="flex items-start gap-2 text-rose-300">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    <span className="font-medium">{item.filename}:</span> {item.reason}
                  </span>
                </p>
              ))}
            </Panel>
          </motion.div>
        )}
      </AnimatePresence>
      {uploadError && <ErrorState message={uploadError} onRetry={() => setUploadError(null)} />}
      {actionError && <ErrorState message={actionError} onRetry={() => setActionError(null)} />}

      <Panel className="surface-card overflow-hidden rounded-[22px]">
        <div className="flex flex-col gap-3 border-b border-white/[0.06] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="text-sm font-semibold text-white">All documents</h2>
            <span className="mt-1 block text-xs text-slate-500">{filteredRows.length} of {rows.length} documents</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[180px] flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Find a document" aria-label="Filter documents by name" className="!w-full !py-2 !pl-9 !pr-3 !text-xs sm:!w-52" />
            </label>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter by processing status" className="!py-2 !text-xs">
              <option value="all">All statuses</option>
              <option value="ready">Ready</option>
              <option value="processing">Processing</option>
              <option value="queued">Queued</option>
              <option value="failed">Failed</option>
            </select>
            <div className="flex rounded-xl border border-white/[0.08] bg-black/10 p-1" aria-label="Document display mode">
              <button onClick={() => setView("list")} aria-label="List view" aria-pressed={view === "list"} className={`rounded-lg p-1.5 ${view === "list" ? "bg-white/10 text-white" : "text-slate-500 hover:text-white"}`}><List className="h-4 w-4" /></button>
              <button onClick={() => setView("grid")} aria-label="Grid view" aria-pressed={view === "grid"} className={`rounded-lg p-1.5 ${view === "grid" ? "bg-white/10 text-white" : "text-slate-500 hover:text-white"}`}><Grid2X2 className="h-4 w-4" /></button>
            </div>
          </div>
        </div>

        {documents.loading && !documents.data && <LoadingState label="Loading documents…" />}
        {documents.error && !documents.data && (
          <div className="p-5">
            <ErrorState message={documents.error} onRetry={documents.refresh} />
          </div>
        )}
        {documents.data && rows.length === 0 && (
          <EmptyState
            icon={FileText}
            title="No documents yet"
            description="Drop a file above to start. Duplicates are detected by content, so the same file cannot be indexed twice."
          />
        )}

        {rows.length > 0 && filteredRows.length === 0 && (
          <EmptyState title="No documents match" description="Try a different name or processing status filter." />
        )}

        {filteredRows.length > 0 && view === "grid" && (
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredRows.map((doc, index) => (
              <motion.article key={doc.id} layout initial={{ opacity: 0, y: 12, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.28, delay: index * 0.035 }} whileHover={{ y: -4 }} className="group rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 transition-colors hover:border-violet-300/20 hover:bg-white/[0.035] hover:shadow-[0_18px_45px_rgba(0,0,0,0.22)]">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-300/10 bg-violet-400/[0.07] font-mono text-[10px] font-semibold uppercase text-violet-200">{doc.file_type}</span>
                  <StatusPill status={doc.status} />
                </div>
                <p className="mt-4 truncate text-sm font-medium text-slate-100" title={doc.filename}>{doc.filename}</p>
                {doc.error && <p className="mt-1 truncate text-xs text-rose-300" title={doc.error}>{doc.error}</p>}
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                  <span>{formatBytes(doc.size_bytes)}</span><span>{formatNumber(doc.chunk_count)} chunks</span><span>{doc.page_count ? `${formatNumber(doc.page_count)} pages` : "Text file"}</span>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-white/[0.05] pt-3">
                  <span className="text-[11px] text-slate-500">{formatDateTime(doc.created_at)}</span>
                  <div className="flex gap-1">
                    <Button variant="ghost" className="!px-2 !py-1.5" onClick={() => setPreviewId(doc.id)} disabled={doc.status === "failed"} title="Preview document"><Eye className="h-4 w-4" /></Button>
                    <Button variant="ghost" className="!px-2 !py-1.5 hover:!text-rose-300" onClick={() => setConfirmId(doc.id)} title="Delete document"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
                {confirmId === doc.id && (
                  <div className="mt-3 flex items-center justify-end gap-2 rounded-xl border border-rose-400/15 bg-rose-400/[0.04] p-2">
                    <span className="mr-auto text-xs text-rose-200">Delete this source?</span>
                    <Button variant="danger" disabled={deleting === doc.id} onClick={() => remove(doc.id)}>{deleting === doc.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Confirm</Button>
                    <Button variant="ghost" onClick={() => setConfirmId(null)}>Cancel</Button>
                  </div>
                )}
              </motion.article>
            ))}
          </div>
        )}

        {filteredRows.length > 0 && view === "list" && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-slate-500">
                <tr className="border-b border-white/[0.05]">
                  <th className="px-5 py-3 font-medium">File</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Chunks</th>
                  <th className="px-5 py-3 text-right font-medium">Pages</th>
                  <th className="px-5 py-3 font-medium">Size</th>
                  <th className="px-5 py-3 font-medium">Uploaded</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((doc, index) => (
                  <motion.tr key={doc.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.24, delay: index * 0.025 }} className="border-b border-white/[0.04] transition hover:bg-white/[0.025]">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <span className="rounded-lg bg-white/[0.05] px-2 py-1 font-mono text-[11px] uppercase text-accent-soft ring-1 ring-white/10">
                          {doc.file_type}
                        </span>
                        <div className="min-w-0">
                          <p className="max-w-[260px] truncate text-slate-100" title={doc.filename}>
                            {doc.filename}
                          </p>
                          {doc.error && (
                            <p className="max-w-[260px] truncate text-xs text-rose-300" title={doc.error}>
                              {doc.error}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <StatusPill status={doc.status} />
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-300">{formatNumber(doc.chunk_count)}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-300">{doc.page_count ? formatNumber(doc.page_count) : "—"}</td>
                    <td className="px-5 py-3 text-slate-400">{formatBytes(doc.size_bytes)}</td>
                    <td className="px-5 py-3 text-slate-400">{formatDateTime(doc.created_at)}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-2">
                        {confirmId === doc.id ? (
                          <>
                            <Button variant="danger" disabled={deleting === doc.id} onClick={() => remove(doc.id)}>
                              {deleting === doc.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                              Confirm
                            </Button>
                            <Button variant="ghost" onClick={() => setConfirmId(null)}>
                              Cancel
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button variant="secondary" onClick={() => setPreviewId(doc.id)} disabled={doc.status === "failed"}>
                              <Eye className="h-3.5 w-3.5" /> Preview
                            </Button>
                            <Button variant="ghost" onClick={() => setConfirmId(doc.id)}>
                              <Trash2 className="h-3.5 w-3.5" /> Delete
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <PreviewDrawer documentId={previewId} onClose={() => setPreviewId(null)} />
    </div>
  );
}
