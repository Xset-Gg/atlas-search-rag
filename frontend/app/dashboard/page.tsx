"use client";

import { motion } from "framer-motion";
import { Activity, ArrowUpRight, Clock3, FileText, Layers3, Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button, EmptyState, ErrorState, Panel, Skeleton, StatusPill } from "@/components/ui";
import { api } from "@/lib/api";
import { formatBytes, formatDateTime, formatMs, formatNumber, formatPercent } from "@/lib/format";
import { usePolling } from "@/lib/hooks";
import { readRecentSearches, recentSearchEventName } from "@/lib/recent-searches";

export default function DashboardPage() {
  const router = useRouter();
  const stats = usePolling(api.stats, 15000);
  const documents = usePolling(api.documents, 15000);
  const [query, setQuery] = useState("");
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    const refreshHistory = () => {
      try {
        setRecentSearches(readRecentSearches());
        setHistoryError(null);
      } catch (error) {
        setHistoryError(error instanceof Error ? error.message : "Could not read local search history.");
      }
    };
    refreshHistory();
    window.addEventListener(recentSearchEventName(), refreshHistory);
    return () => window.removeEventListener(recentSearchEventName(), refreshHistory);
  }, []);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    router.push(`/chat?q=${encodeURIComponent(trimmed)}`);
  };

  const data = stats.data;
  const overview = data?.overview;
  const latestDocuments = [...(documents.data?.documents ?? [])]
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 5);
  const chartMax = Math.max(1, ...(data?.daily.map((point) => point.queries) ?? []));
  const dateLabel = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" }).format(new Date());

  return (
    <div className="mx-auto max-w-[1480px] space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{dateLabel}</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.04em] text-white sm:text-[2.4rem]">Your research, in focus.</h1>
          <p className="mt-2 max-w-xl text-sm text-slate-400">Search across your knowledge base and get answers grounded in your source documents.</p>
        </div>
        <Link href="/documents" className="hidden text-sm text-slate-400 transition hover:text-white sm:inline-flex sm:items-center sm:gap-2">
          Manage library <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
        <div className="relative overflow-hidden rounded-[26px] border border-violet-300/[0.18] bg-[linear-gradient(116deg,rgba(49,43,105,0.64),rgba(22,31,66,0.76)_55%,rgba(16,28,47,0.9))] p-5 shadow-[0_30px_90px_-40px_rgba(74,76,210,0.42)] sm:p-8">
          <div className="pointer-events-none absolute -right-10 -top-32 h-80 w-80 rounded-full bg-violet-500/15 blur-3xl" />
          <div className="pointer-events-none absolute bottom-[-140px] left-[42%] h-64 w-64 rounded-full bg-blue-500/10 blur-3xl" />
          <div className="relative">
            <div className="mb-5 flex items-center gap-2 text-xs font-medium text-violet-200">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-violet-200/20 bg-violet-300/10"><Sparkles className="h-3.5 w-3.5" /></span>
              Ask your knowledge base
            </div>
            <form onSubmit={submitSearch} className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#0d1222]/75 p-2 shadow-[0_18px_50px_rgba(0,0,0,0.24)] backdrop-blur-xl sm:flex-row sm:items-center">
              <Search className="ml-3 hidden h-5 w-5 shrink-0 text-slate-500 sm:block" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Ask a question or describe what you’re researching…"
                aria-label="Ask your knowledge base"
                maxLength={2000}
                className="min-w-0 flex-1 border-0 bg-transparent px-3 py-3 text-[15px] shadow-none focus:ring-0 sm:px-1"
              />
              <Button type="submit" variant="primary" disabled={!query.trim()} className="!rounded-xl !px-5 !py-3">
                Ask Atlas <ArrowUpRight className="h-4 w-4" />
              </Button>
            </form>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-400">
              <span>Answers include citations to the original passages.</span>
              <Link href="/search" className="transition hover:text-violet-200">Open passage search <span aria-hidden="true">→</span></Link>
            </div>
          </div>
        </div>
      </motion.section>

      {stats.loading && !overview ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((item) => <Skeleton className="h-28" key={item} />)}</div>
      ) : stats.error && !overview ? (
        <ErrorState message={stats.error} onRetry={stats.refresh} />
      ) : overview ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Indexed documents" value={formatNumber(overview.documents.ready)} detail={`${formatNumber(overview.documents.total)} total`} icon={FileText} color="violet" />
          <Stat label="Searchable passages" value={formatNumber(overview.index.chunks)} detail={`${formatNumber(overview.index.words)} words indexed`} icon={Layers3} color="blue" />
          <Stat label="Questions asked" value={formatNumber(overview.queries.total)} detail={`${formatPercent(overview.queries.refusal_rate)} unsupported`} icon={Sparkles} color="cyan" />
          <Stat label="Typical response" value={formatMs(overview.queries.avg_latency_ms)} detail={`p95 ${formatMs(overview.queries.p95_latency_ms)}`} icon={Clock3} color="purple" />
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[1.4fr_0.85fr]">
        <Panel className="surface-card overflow-hidden rounded-[22px]">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-sm font-semibold text-white">Recently added</h2>
              <p className="mt-1 text-xs text-slate-500">Latest files from your document library</p>
            </div>
            <Link href="/documents" className="text-xs text-violet-200 transition hover:text-white">View library <span aria-hidden="true">→</span></Link>
          </div>
          {documents.loading && !documents.data ? (
            <div className="space-y-3 p-5">{[0, 1, 2].map((item) => <Skeleton className="h-14" key={item} />)}</div>
          ) : documents.error && !documents.data ? (
            <div className="p-5"><ErrorState message={documents.error} onRetry={documents.refresh} /></div>
          ) : latestDocuments.length ? (
            <ul className="divide-y divide-white/[0.045]">
              {latestDocuments.map((document) => (
                <li key={document.id} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-white/[0.02] sm:px-6">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-violet-300/10 bg-violet-400/[0.07] font-mono text-[10px] font-semibold uppercase text-violet-200">{document.file_type}</div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-200" title={document.filename}>{document.filename}</p>
                    <p className="mt-1 text-[11px] text-slate-500">{formatBytes(document.size_bytes)} <span className="px-1">·</span> {formatDateTime(document.created_at)}</p>
                  </div>
                  <StatusPill status={document.status} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={FileText} title="Your library starts here" description="Upload your first document to make it searchable." action={<Link href="/documents" className="text-sm font-medium text-violet-200 hover:text-white">Add documents →</Link>} />
          )}
        </Panel>

        <Panel className="surface-card rounded-[22px] p-5 sm:p-6">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Search activity</h2>
              <p className="mt-1 text-xs text-slate-500">Daily queries · last 14 days</p>
            </div>
            <Link href="/analytics" aria-label="View analytics" className="rounded-lg border border-white/[0.08] p-2 text-slate-400 transition hover:text-white"><ArrowUpRight className="h-3.5 w-3.5" /></Link>
          </div>
          {data?.daily.length ? (
            <div className="mt-6 flex h-28 items-end gap-1.5" role="img" aria-label="Daily query volume over the last 14 days">
              {data.daily.map((point) => (
                <div key={point.date} className="group relative flex h-full flex-1 items-end" title={`${point.date}: ${point.queries} queries`}>
                  <div className="w-full rounded-t-md bg-gradient-to-t from-indigo-500/40 to-violet-300/90 transition group-hover:from-indigo-400 group-hover:to-sky-200" style={{ height: `${Math.max(point.queries ? 8 : 3, (point.queries / chartMax) * 100)}%` }} />
                </div>
              ))}
            </div>
          ) : stats.loading ? <Skeleton className="mt-6 h-28" /> : <p className="mt-8 text-center text-sm text-slate-500">No search activity recorded yet.</p>}
          <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-4 text-xs">
            <span className="text-slate-500">{overview ? `${formatNumber(overview.active_jobs)} processing jobs` : "Activity overview"}</span>
            <span className="inline-flex items-center gap-1 text-slate-400"><Activity className="h-3.5 w-3.5 text-sky-300" />Live data</span>
          </div>
        </Panel>
      </div>

      <Panel className="surface-card rounded-[22px] p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Recent searches</h2>
            <p className="mt-1 text-xs text-slate-500">Searches made in this browser</p>
          </div>
          <Clock3 className="h-4 w-4 text-slate-500" />
        </div>
        {historyError ? <p className="text-xs text-amber-300">{historyError}</p> : recentSearches.length ? (
          <div className="flex flex-wrap gap-2">
            {recentSearches.slice(0, 6).map((search) => (
              <button key={search} onClick={() => router.push(`/chat?q=${encodeURIComponent(search)}`)} className="inline-flex max-w-full items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2 text-left text-xs text-slate-300 transition hover:border-violet-300/20 hover:bg-violet-300/[0.05] hover:text-white">
                <Search className="h-3 w-3 shrink-0 text-violet-200" /><span className="truncate">{search}</span>
              </button>
            ))}
          </div>
        ) : <p className="text-sm text-slate-500">Your completed questions will appear here.</p>}
      </Panel>
    </div>
  );
}

function Stat({ label, value, detail, icon: Icon, color }: { label: string; value: string; detail: string; icon: typeof FileText; color: "violet" | "blue" | "cyan" | "purple" }) {
  const tones = {
    violet: "border-violet-300/15 bg-violet-300/[0.07] text-violet-200",
    blue: "border-blue-300/15 bg-blue-300/[0.07] text-blue-200",
    cyan: "border-sky-300/15 bg-sky-300/[0.07] text-sky-200",
    purple: "border-purple-300/15 bg-purple-300/[0.07] text-purple-200",
  };
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="surface-card rounded-[18px] p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-400">{label}</p>
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg border ${tones[color]}`}><Icon className="h-4 w-4" /></span>
      </div>
      <p className="mt-4 text-[1.7rem] font-semibold tracking-tight text-white">{value}</p>
      <p className="mt-1 text-[11px] text-slate-500">{detail}</p>
    </motion.div>
  );
}
