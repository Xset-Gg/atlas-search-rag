"use client";


import { AnimatePresence, motion } from "framer-motion";
import { FolderKanban, FolderPlus, Plus, Trash2, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button, EmptyState, ErrorState, LoadingState, Panel, SectionTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { usePolling } from "@/lib/hooks";
import type { DocumentRow } from "@/lib/types";

interface Collection {
  id: string;
  name: string;
  description: string;
  documentIds: string[];
  createdAt: string;
}

const STORAGE_KEY = "atlas-collections-v1";

function isCollection(value: unknown): value is Collection {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" &&
    typeof item.name === "string" &&
    typeof item.description === "string" &&
    typeof item.createdAt === "string" &&
    Array.isArray(item.documentIds) &&
    item.documentIds.every((documentId) => typeof documentId === "string");
}

export default function CollectionsPage() {
  const documents = usePolling(api.documents, 15000);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (!Array.isArray(parsed) || !parsed.every(isCollection)) throw new Error("Saved collections have an invalid format.");
        setCollections(parsed);
      }
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : "Could not load browser-local collections.");
    } finally {
      setStorageReady(true);
    }
  }, []);

  const save = (next: Collection[]) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setCollections(next);
      setStorageError(null);
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : "Could not save collections in this browser.");
    }
  };

  const createCollection = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    save([{ id: crypto.randomUUID(), name: trimmed, description: description.trim(), documentIds: [], createdAt: new Date().toISOString() }, ...collections]);
    setName("");
    setDescription("");
  };

  const addDocument = (collection: Collection, documentId: string) => {
    if (!documentId || collection.documentIds.includes(documentId)) return;
    save(collections.map((item) => item.id === collection.id ? { ...item, documentIds: [...item.documentIds, documentId] } : item));
  };

  const removeDocument = (collection: Collection, documentId: string) => {
    save(collections.map((item) => item.id === collection.id ? { ...item, documentIds: item.documentIds.filter((id) => id !== documentId) } : item));
  };

  const documentRows = documents.data?.documents ?? [];
  const findDocument = (id: string): DocumentRow | undefined => documentRows.find((document) => document.id === id);

  return (
    <div className="mx-auto max-w-[1480px] space-y-7">
      <SectionTitle title="Collections" subtitle="Bring related sources together into focused research groups." />

      <div className="flex items-start gap-3 rounded-2xl border border-sky-300/10 bg-sky-300/[0.035] p-4 text-xs leading-relaxed text-slate-400">
        <FolderKanban className="mt-0.5 h-4 w-4 shrink-0 text-sky-200" />
        <p>Collections are saved in this browser and organize references to files in your library. They do not duplicate or move documents.</p>
      </div>
      {storageError && <ErrorState message={storageError} onRetry={() => window.location.reload()} />}

      <Panel className="surface-card relative overflow-hidden rounded-[22px] p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-14 -top-20 h-52 w-52 rounded-full bg-violet-300/[0.065] blur-[70px]" />
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-300/15 bg-violet-300/[0.07] text-violet-200"><FolderPlus className="h-4 w-4" /></div>
          <div>
            <p className="eyebrow mb-1">CURATE YOUR SOURCES</p>
            <h2 className="text-sm font-semibold text-white">Create a collection</h2>
            <p className="mt-1 text-xs text-slate-500">Start a focused group for a project, topic, or team.</p>
          </div>
        </div>
        <form onSubmit={createCollection} className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto]">
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Collection name" aria-label="Collection name" required />
          <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={180} placeholder="Short description (optional)" aria-label="Collection description" />
          <Button type="submit" variant="primary" disabled={!storageReady || !name.trim()}><Plus className="h-4 w-4" /> Create</Button>
        </form>
      </Panel>

      {!storageReady ? <LoadingState label="Loading collections…" /> : collections.length === 0 ? (
        <Panel className="surface-card rounded-[22px]">
          <EmptyState icon={FolderKanban} title="No collections yet" description="Create your first collection above, then add documents from your library." />
        </Panel>
      ) : (
        <motion.div layout className="grid gap-4 xl:grid-cols-2">
          <AnimatePresence mode="popLayout">
          {collections.map((collection, index) => {
            const memberDocuments = collection.documentIds.map(findDocument).filter((document): document is DocumentRow => document !== undefined);
            const availableDocuments = documentRows.filter((document) => !collection.documentIds.includes(document.id));
            return (
              <motion.div key={collection.id} layout initial={{ opacity: 0, y: 18, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.32, delay: index * 0.055 }} whileHover={{ y: -3 }}>
              <Panel className="surface-card h-full overflow-hidden rounded-[22px]">
                <div className="flex items-start gap-3 border-b border-white/[0.06] bg-gradient-to-r from-violet-300/[0.035] to-transparent p-5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-violet-300/15 bg-violet-300/[0.07] text-violet-200"><FolderKanban className="h-4 w-4" /></div>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-semibold text-white">{collection.name}</h2>
                    <p className="mt-1 truncate text-xs text-slate-500">{collection.description || "No description"} <span className="px-1">·</span> Created {formatDateTime(collection.createdAt)}</p>
                  </div>
                  <button onClick={() => save(collections.filter((item) => item.id !== collection.id))} aria-label={`Delete ${collection.name}`} title="Delete collection" className="rounded-lg p-2 text-slate-500 transition hover:bg-rose-400/10 hover:text-rose-200"><Trash2 className="h-4 w-4" /></button>
                </div>
                <div className="flex flex-col space-y-3 p-5">
                  {documents.loading && !documents.data ? <LoadingState label="Loading library…" /> : documents.error && !documents.data ? <ErrorState message={documents.error} onRetry={documents.refresh} /> : (
                    <>
                      {memberDocuments.length ? (
                        <ul className="space-y-2">
                          {memberDocuments.map((document, documentIndex) => (
                            <motion.li key={document.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: documentIndex * 0.035 }} className="flex items-center gap-3 rounded-xl border border-white/[0.055] bg-white/[0.02] px-3 py-2.5 transition hover:border-violet-200/15 hover:bg-white/[0.035]">
                              <span className="w-9 shrink-0 rounded-md bg-violet-300/[0.07] px-1.5 py-1 text-center font-mono text-[9px] uppercase text-violet-200">{document.file_type}</span>
                              <span className="min-w-0 flex-1 truncate text-xs text-slate-300" title={document.filename}>{document.filename}</span>
                              <button onClick={() => removeDocument(collection, document.id)} aria-label={`Remove ${document.filename}`} title="Remove from collection" className="rounded-md p-1 text-slate-500 hover:bg-white/5 hover:text-white"><X className="h-3.5 w-3.5" /></button>
                            </motion.li>
                          ))}
                        </ul>
                      ) : <p className="py-3 text-center text-xs text-slate-500">No sources in this collection yet.</p>}
                      {availableDocuments.length ? (
                        <select value="" onChange={(event) => addDocument(collection, event.target.value)} aria-label={`Add document to ${collection.name}`} className="w-full !text-xs">
                          <option value="">Add a document…</option>
                          {availableDocuments.map((document) => <option value={document.id} key={document.id}>{document.filename}</option>)}
                        </select>
                      ) : documentRows.length === 0 ? (
                        <p className="text-xs text-slate-500">Upload files in the document library to add them here.</p>
                      ) : null}
                    </>
                  )}
                  <p className="border-t border-white/[0.05] pt-3 text-[11px] text-slate-500">{memberDocuments.length} source{memberDocuments.length === 1 ? "" : "s"} · browser-local</p>
                </div>
              </Panel>
              </motion.div>
            );
          })}
          </AnimatePresence>
        </motion.div>
      )}
    </div>
  );
}
