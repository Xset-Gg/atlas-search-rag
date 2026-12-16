"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, Bot, FileText, MessageSquarePlus, Search, Send, Trash2, User } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import PreviewDrawer from "@/components/PreviewDrawer";
import { Button, EmptyState, ErrorState, LoadingState, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDateTime, formatMs, pageLabel } from "@/lib/format";
import { usePolling } from "@/lib/hooks";
import type { ChatMessage, Citation } from "@/lib/types";
import { recordRecentSearch } from "@/lib/recent-searches";
import Link from "next/link";

const SUGGESTIONS = [
  "How many days of annual leave do employees get?",
  "What temperature must pharmaceutical products be stored at?",
  "How long are express deliveries guaranteed in the Gulf?",
  "What is the reorder point for the forklift battery?",
];

interface Source {
  documentId: string;
  chunkId: number;
  question: string;
}

export default function ChatPage() {
  const conversations = usePolling(api.conversations, null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  // Conversations created by sending a message already hold their messages in state; do not refetch them.
  const locallyCreated = useRef<string | null>(null);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    if (activeId === locallyCreated.current) return;
    let cancelled = false;
    setLoadingThread(true);
    setThreadError(null);
    api
      .conversation(activeId)
      .then((conversation) => !cancelled && setMessages(conversation.messages))
      .catch((err) => !cancelled && setThreadError(err instanceof Error ? err.message : "Could not load conversation"))
      .finally(() => !cancelled && setLoadingThread(false));
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pendingQuestion]);

  useEffect(() => {
    const initialQuery = new URLSearchParams(window.location.search).get("q");
    if (initialQuery) setDraft(initialQuery.slice(0, 2000));
  }, []);

  const startNew = async () => {
    setSendError(null);
    try {
      const created = await api.createConversation();
      conversations.refresh();
      setActiveId(created.id);
      setMessages([]);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Could not start a conversation");
    }
  };

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || pendingQuestion) return;
    setSendError(null);
    let conversationId = activeId;
    try {
      if (!conversationId) {
        const created = await api.createConversation();
        conversationId = created.id;
        locallyCreated.current = created.id;
        setActiveId(created.id);
        conversations.refresh();
      }
      setDraft("");
      setPendingQuestion(content);
      const result = await api.sendMessage(conversationId, content);
      setMessages((prev) => [...prev, result.user_message, result.assistant_message]);
      conversations.refresh();
      try {
        recordRecentSearch(content);
        setHistoryError(null);
      } catch (historyErr) {
        setHistoryError(historyErr instanceof Error ? historyErr.message : "Could not save recent search history.");
      }
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Message failed to send");
      setDraft(content);
    } finally {
      setPendingQuestion(null);
    }
  };

  const remove = async (id: string) => {
    try {
      await api.deleteConversation(id);
      if (activeId === id) setActiveId(null);
      conversations.refresh();
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Could not delete conversation");
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      send(draft);
    }
  };

  const lastQuestionFor = (index: number) => {
    for (let i = index - 1; i >= 0; i -= 1) {
      if (messages[i].role === "user") return messages[i].content;
    }
    return "";
  };

  const list = conversations.data?.conversations ?? [];

  return (
    <div className="mx-auto max-w-[1480px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Grounded answers · cited sources</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">AI Search</h1>
          <p className="mt-1 text-sm text-slate-400">Ask questions across your indexed documents and explore the evidence.</p>
        </div>
        <Link href="/search" className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-xs text-slate-300 transition hover:border-violet-300/20 hover:text-white"><Search className="h-3.5 w-3.5" /> Passage search <ArrowUpRight className="h-3 w-3" /></Link>
      </div>
      <div className="grid gap-4 lg:h-[calc(100vh-13rem)] lg:grid-cols-[260px_1fr]">
      <Panel className="surface-card flex min-h-[200px] flex-col overflow-hidden rounded-[20px] lg:min-h-0">
        <div className="border-b border-white/[0.06] p-4">
          <Button variant="primary" className="w-full" onClick={startNew}>
            <MessageSquarePlus className="h-4 w-4" /> New conversation
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {conversations.loading && !conversations.data && <LoadingState label="Loading…" />}
          {conversations.error && !conversations.data && (
            <div className="p-2">
              <ErrorState message={conversations.error} onRetry={conversations.refresh} />
            </div>
          )}
          {list.length === 0 && conversations.data && (
            <p className="px-3 py-8 text-center text-xs text-slate-500">Your conversation history is saved here.</p>
          )}
          <ul className="space-y-1">
            {list.map((conversation) => {
              const active = conversation.id === activeId;
              return (
                <li key={conversation.id} className="group relative">
                  <button
                    onClick={() => setActiveId(conversation.id)}
                    className={`w-full rounded-xl px-3 py-2.5 text-left transition ${
                      active ? "bg-white/[0.07] text-white ring-1 ring-white/10" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                    }`}
                  >
                    <p className="truncate text-sm">{conversation.title}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {conversation.message_count} message(s) · {formatDateTime(conversation.updated_at)}
                    </p>
                  </button>
                  <button
                    onClick={() => remove(conversation.id)}
                    aria-label="Delete conversation"
                    className="absolute right-2 top-2.5 hidden rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-300 group-hover:block"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </Panel>

      <Panel className="surface-card flex min-h-[520px] flex-col overflow-hidden rounded-[20px]">
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {!activeId && messages.length === 0 && (
            <EmptyState
              icon={Bot}
              title="Ask your documents anything"
              description="Answers come only from passages in your uploaded files, with numbered citations you can open. If the documents don’t cover a question, the assistant says so."
              action={
                <div className="flex max-w-xl flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      onClick={() => send(suggestion)}
                      className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-slate-300 transition hover:border-accent/40 hover:text-white"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              }
            />
          )}

          {loadingThread && <LoadingState label="Loading conversation…" />}
          {threadError && <ErrorState message={threadError} onRetry={() => setActiveId(activeId)} />}

          <AnimatePresence initial={false}>
            {messages.map((message, index) => (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex gap-3 ${message.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {message.role === "assistant" && <Avatar icon={Bot} accent />}
                <div className={`max-w-[85%] ${message.role === "user" ? "order-first" : ""}`}>
                  <div
                    className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      message.role === "user"
                        ? "bg-accent-gradient text-white shadow-glow"
                        : "border border-white/[0.07] bg-white/[0.03] text-slate-200"
                    }`}
                  >
                    <p className="whitespace-pre-line">{message.content}</p>
                  </div>
                  {message.role === "assistant" && (
                    <AssistantMeta
                      message={message}
                      onOpen={(citation: Citation) => setSource({ documentId: citation.document_id, chunkId: citation.chunk_id, question: lastQuestionFor(index) })}
                    />
                  )}
                </div>
                {message.role === "user" && <Avatar icon={User} />}
              </motion.div>
            ))}

            {pendingQuestion && (
              <motion.div key="pending" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-3">
                <div className="max-w-[85%] rounded-2xl bg-accent-gradient px-4 py-3 text-sm text-white shadow-glow">
                  <p className="whitespace-pre-line">{pendingQuestion}</p>
                </div>
                <Avatar icon={User} />
              </motion.div>
            )}
            {pendingQuestion && (
              <motion.div key="typing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-3">
                <Avatar icon={Bot} accent />
                <div className="flex items-center gap-1 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 py-4">
                  {[0, 1, 2].map((dot) => (
                    <motion.span
                      key={dot}
                      className="h-1.5 w-1.5 rounded-full bg-accent-soft"
                      animate={{ opacity: [0.2, 1, 0.2] }}
                      transition={{ duration: 1.1, repeat: Infinity, delay: dot * 0.18 }}
                    />
                  ))}
                  <span className="ml-2 text-xs text-slate-500">Searching your documents…</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <div ref={endRef} />
        </div>

        <div className="border-t border-white/[0.06] p-4">
          {historyError && <p className="mb-2 text-xs text-amber-300">{historyError}</p>}
          {sendError && (
            <div className="mb-3">
              <ErrorState message={sendError} onRetry={() => setSendError(null)} />
            </div>
          )}
          <div className="flex items-end gap-3">
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              rows={2}
              maxLength={2000}
              placeholder="Ask a question about your documents… (Enter to send, Shift+Enter for a new line)"
              className="min-h-[52px] flex-1 resize-none"
              aria-label="Message"
              disabled={pendingQuestion !== null}
            />
            <Button variant="primary" className="h-[52px]" onClick={() => send(draft)} disabled={!draft.trim() || pendingQuestion !== null}>
              <Send className="h-4 w-4" /> Send
            </Button>
          </div>
        </div>
      </Panel>

      <PreviewDrawer
        documentId={source?.documentId ?? null}
        highlightChunkId={source?.chunkId ?? null}
        highlightQuery={source?.question ?? ""}
        onClose={() => setSource(null)}
      />
      </div>
    </div>
  );
}

function Avatar({ icon: Icon, accent = false }: { icon: typeof Bot; accent?: boolean }) {
  return (
    <div
      className={`mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ring-1 ${
        accent ? "bg-accent/15 ring-accent/30 text-accent-soft" : "bg-white/[0.05] ring-white/10 text-slate-300"
      }`}
    >
      <Icon className="h-4 w-4" />
    </div>
  );
}

function AssistantMeta({ message, onOpen }: { message: ChatMessage; onOpen: (citation: Citation) => void }) {
  const modeLabel =
    message.answer_mode === "llm"
      ? `LLM · ${message.model ?? "model"}`
      : message.answer_mode === "extractive"
        ? "Extractive · local, no LLM"
        : "Not in documents";
  const modeStyle =
    message.answer_mode === "llm"
      ? "bg-violet-400/10 text-violet-300 ring-violet-400/30"
      : message.answer_mode === "extractive"
        ? "bg-sky-400/10 text-sky-300 ring-sky-400/30"
        : "bg-amber-400/10 text-amber-300 ring-amber-400/30";

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
        <span className={`rounded-md px-2 py-0.5 ring-1 ${modeStyle}`}>{modeLabel}</span>
        {message.partial && <span className="rounded-md bg-amber-400/10 px-2 py-0.5 text-amber-300 ring-1 ring-amber-400/30">Partial match</span>}
        {message.latency_ms !== null && <span>{formatMs(message.latency_ms)}</span>}
      </div>
      {message.citations.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {message.citations.map((citation) => (
            <button
              key={`${citation.chunk_id}-${citation.number}`}
              onClick={() => onOpen(citation)}
              title={citation.snippet}
              className="inline-flex max-w-full items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-left text-xs text-slate-300 transition hover:border-accent/40 hover:bg-accent/10 hover:text-white"
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-accent/20 text-[10px] font-semibold text-accent-soft">
                {citation.number}
              </span>
              <FileText className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="truncate">{citation.filename}</span>
              <span className="shrink-0 text-slate-500">{pageLabel(citation.page)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
