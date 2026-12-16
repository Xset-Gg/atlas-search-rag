"use client";

import { motion } from "framer-motion";
import { Activity, ArrowUpRight, Clock3, FileText, Layers3, Search, Sparkles, Upload } from "lucide-react";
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
  const health = usePolling(api.health, 30000);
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
  const promptIdeas = [
    "What are the key policies I should know?",
    "Find requirements related to shipping",
    "What information is available in my library?",
  ];

  return (
    <div className="mx-auto max-w-[1480px] space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow flex items-center gap-2"><span className="h-px w-5 bg-gradient-to-r from-violet-300 to-blue-300" />{dateLabel} <span className="text-slate-700">/</span> Atlas workspace</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-0.055em] text-white sm:text-[2.65rem]">Good research starts <span className="bg-gradient-to-r from-violet-200 via-indigo-200 to-sky-200 bg-clip-text text-transparent">with a question.</span></h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-400">Your documents, connected. Ask across your private knowledge base and follow every answer back to its source.</p>
        </div>
        <Link href="/documents" className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] px-3.5 py-2.5 text-xs font-medium text-slate-300 transition hover:border-violet-300/20 hover:bg-violet-300/[0.04] hover:text-white">
          <Upload className="h-3.5 w-3.5 text-violet-200" /> Add to library <ArrowUpRight className="h-3 w-3 text-slate-500" />
        </Link>
      </div>

      <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
        <div className="relative isolate overflow-hidden rounded-[28px] border border-violet-200/[0.14] bg-[linear-gradient(116deg,rgba(30,27,64,0.96),rgba(17,25,51,0.96)_52%,rgba(11,24,39,0.98))] shadow-[0_35px_110px_-45px_rgba(81,73,194,0.55),inset_0_1px_0_rgba(255,255,255,0.07)]">
          <div className="pointer-events-none absolute inset-0 -z-10 opacity-40" style={{ backgroundImage: "radial-gradient(circle at 1px 1px, rgba(196,187,255,.25) 1px, transparent 0)", backgroundSize: "30px 30px", maskImage: "linear-gradient(90deg, transparent, black 68%)" }} />
          <div className="ambient-orb pointer-events-none absolute -right-24 -top-32 -z-10 h-[420px] w-[420px] rounded-full bg-violet-500/15 blur-[90px]" />
          <div className="ambient-orb-slow pointer-events-none absolute -bottom-48 right-[20%] -z-10 h-[360px] w-[360px] rounded-full bg-blue-500/[0.12] blur-[90px]" />
          <div className="grid min-h-[310px] lg:grid-cols-[1.25fr_0.75fr]">
            <div className="relative z-10 p-5 sm:p-8 lg:p-9">
              <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-violet-200/[0.14] bg-violet-200/[0.055] px-3 py-1.5 text-[10px] font-semibold tracking-[0.12em] text-violet-100/85">
                <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-violet-300 opacity-35" /><span className="relative inline-flex h-2 w-2 rounded-full bg-violet-200" /></span>
                YOUR PRIVATE KNOWLEDGE BASE
              </div>
              <h2 className="max-w-[620px] text-[1.7rem] font-semibold leading-[1.2] tracking-[-0.045em] text-white sm:text-[2rem]">What would you like to <span className="text-violet-200">discover?</span></h2>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-300/70">Ask a question. Atlas searches your sources and brings back an answer with evidence you can inspect.</p>
              <form onSubmit={submitSearch} className="mt-6 flex flex-col gap-2 rounded-2xl border border-white/[0.12] bg-[#090d1a]/75 p-2 shadow-[0_18px_48px_rgba(0,0,0,0.3)] backdrop-blur-xl transition focus-within:border-violet-200/30 focus-within:shadow-[0_0_0_3px_rgba(156,124,255,0.08),0_18px_48px_rgba(0,0,0,0.3)] sm:flex-row sm:items-center">
                <Search className="ml-3 hidden h-[18px] w-[18px] shrink-0 text-violet-200/70 sm:block" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ask anything about your documents…" aria-label="Ask your knowledge base" maxLength={2000} className="min-w-0 flex-1 border-0 bg-transparent px-3 py-3 text-[14px] shadow-none focus:ring-0 sm:px-1" />
                <Button type="submit" variant="primary" disabled={!query.trim()} className="!rounded-xl !px-5 !py-3 !shadow-[0_8px_24px_rgba(114,83,231,0.25)]">
                  Ask Atlas <ArrowUpRight className="h-4 w-4" />
                </Button>
              </form>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-[10px] text-slate-400/80">
                <span className="inline-flex items-center gap-1.5"><Sparkles className="h-3 w-3 text-violet-200/70" /> Answers cite your original passages</span>
                <Link href="/search" className="transition hover:text-violet-200">Tune retrieval settings <span aria-hidden="true">→</span></Link>
              </div>
              <div className="mt-6 flex flex-wrap gap-2">
                {promptIdeas.map((idea, index) => (
                  <motion.button key={idea} type="button" onClick={() => setQuery(idea)} whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }} transition={{ type: "spring", stiffness: 400, damping: 24 }} className="rounded-full border border-white/[0.08] bg-white/[0.025] px-3 py-1.5 text-[10px] text-slate-300/80 transition hover:border-violet-200/25 hover:bg-violet-200/[0.06] hover:text-white">
                    <span className="mr-1.5 text-violet-200/60">0{index + 1}</span>{idea}
                  </motion.button>
                ))}
              </div>
            </div>
            <KnowledgeOrbit overview={overview} connected={Boolean(health.data)} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.075] bg-black/[0.13] px-5 py-3 text-[10px] sm:px-8 lg:px-9">
            <div className="flex items-center gap-2 text-slate-400"><span className={`h-1.5 w-1.5 rounded-full ${health.data ? "signal-pulse bg-emerald-300" : health.error ? "bg-rose-300" : "animate-pulse bg-slate-500"}`} />{health.data ? `Connected · ${health.data.embedding.active}` : health.error ? "API connection unavailable" : "Connecting to your index"}</div>
            <div className="flex items-center gap-3 text-slate-500"><span>PDF</span><span className="h-3 w-px bg-white/10" /><span>DOCX</span><span className="h-3 w-px bg-white/10" /><span>TXT</span><span className="h-3 w-px bg-white/10" /><span>CSV</span></div>
          </div>
        </div>
      </motion.section>

      {stats.loading && !overview ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((item) => <Skeleton className="h-28" key={item} />)}</div>
      ) : stats.error && !overview ? (
        <ErrorState message={stats.error} onRetry={stats.refresh} />
      ) : overview ? (
        <motion.div initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.075 } } }} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Indexed documents" value={formatNumber(overview.documents.ready)} detail={`${formatNumber(overview.documents.total)} total`} icon={FileText} color="violet" />
          <Stat label="Searchable passages" value={formatNumber(overview.index.chunks)} detail={`${formatNumber(overview.index.words)} words indexed`} icon={Layers3} color="blue" />
          <Stat label="Questions asked" value={formatNumber(overview.queries.total)} detail={`${formatPercent(overview.queries.refusal_rate)} unsupported`} icon={Sparkles} color="cyan" />
          <Stat label="Typical response" value={formatMs(overview.queries.avg_latency_ms)} detail={`p95 ${formatMs(overview.queries.p95_latency_ms)}`} icon={Clock3} color="purple" />
        </motion.div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[1.4fr_0.85fr]">
        <Panel className="surface-card overflow-hidden rounded-[22px]">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4 sm:px-6">
            <div>
              <p className="eyebrow mb-1">LIBRARY / ACTIVITY</p><h2 className="text-sm font-semibold text-white">Recently added</h2>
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
              <p className="eyebrow mb-1">QUERY VOLUME</p><h2 className="text-sm font-semibold text-white">Search activity</h2>
              <p className="mt-1 text-xs text-slate-500">Daily queries · last 14 days</p>
            </div>
            <Link href="/analytics" aria-label="View analytics" className="rounded-lg border border-white/[0.08] p-2 text-slate-400 transition hover:text-white"><ArrowUpRight className="h-3.5 w-3.5" /></Link>
          </div>
          {data?.daily.length ? (
            <div className="mt-6 flex h-28 items-end gap-1.5" role="img" aria-label="Daily query volume over the last 14 days">
              {data.daily.map((point) => (
                <div key={point.date} className="group relative flex h-full flex-1 items-end" title={`${point.date}: ${point.queries} queries`}>
                  <motion.div initial={{ height: "0%" }} animate={{ height: `${Math.max(point.queries ? 8 : 3, (point.queries / chartMax) * 100)}%` }} transition={{ duration: 0.65, delay: 0.04 }} className="w-full rounded-t-md bg-gradient-to-t from-indigo-500/50 via-violet-400/80 to-sky-200/90 transition group-hover:from-indigo-400 group-hover:to-sky-100" />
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
            <p className="eyebrow mb-1">YOUR HISTORY</p><h2 className="text-sm font-semibold text-white">Recent searches</h2>
            <p className="mt-1 text-xs text-slate-500">Searches made in this browser</p>
          </div>
          <Clock3 className="h-4 w-4 text-slate-500" />
        </div>
        {historyError ? <p className="text-xs text-amber-300">{historyError}</p> : recentSearches.length ? (
          <div className="flex flex-wrap gap-2">
            {recentSearches.slice(0, 6).map((search, index) => (
              <motion.button initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }} key={search} onClick={() => router.push(`/chat?q=${encodeURIComponent(search)}`)} className="inline-flex max-w-full items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2 text-left text-xs text-slate-300 transition hover:border-violet-300/20 hover:bg-violet-300/[0.05] hover:text-white">
                <Search className="h-3 w-3 shrink-0 text-violet-200" /><span className="truncate">{search}</span>
              </motion.button>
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
    <motion.div variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0 } }} whileHover={{ y: -4 }} transition={{ duration: 0.25 }} className="surface-card group relative overflow-hidden rounded-[18px] p-4 sm:p-5">
      <div className="pointer-events-none absolute -right-12 -top-14 h-32 w-32 rounded-full bg-violet-300/[0.045] blur-2xl transition-colors group-hover:bg-violet-300/[0.09]" />
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-400">{label}</p>
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg border ${tones[color]}`}><Icon className="h-4 w-4" /></span>
      </div>
      <p className="mt-4 text-[1.7rem] font-semibold tracking-tight text-white">{value}</p>
      <p className="mt-1 text-[11px] text-slate-500">{detail}</p>
    </motion.div>
  );
}

function KnowledgeOrbit({ overview, connected }: { overview: { documents: { ready: number }; index: { chunks: number } } | undefined; connected: boolean }) {
  const nodes = [[75, 110], [133, 138], [187, 81], [235, 127], [300, 94], [91, 195], [142, 154], [191, 210], [246, 161], [292, 205]];
  return (
    <div className="relative hidden min-h-[290px] items-center justify-center overflow-hidden lg:flex" aria-label="Knowledge index visualization">
      <motion.div className="ambient-orb-slow absolute h-[240px] w-[240px] rounded-full bg-indigo-400/[0.09] blur-[55px]" />
      <motion.svg viewBox="0 0 360 300" className="relative z-10 h-[280px] w-full max-w-[440px] overflow-visible" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} aria-hidden="true">
        <defs>
          <radialGradient id="atlasCore"><stop stopColor="#b5a2ff" stopOpacity=".4" /><stop offset="1" stopColor="#6354d9" stopOpacity=".02" /></radialGradient>
          <linearGradient id="atlasOrbit" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#b69aff" stopOpacity=".7" /><stop offset="1" stopColor="#55b8ff" stopOpacity=".14" /></linearGradient>
        </defs>
        <motion.ellipse cx="187" cy="146" rx="136" ry="80" fill="none" stroke="url(#atlasOrbit)" strokeOpacity=".33" strokeDasharray="2 7" animate={{ rotate: [0, 360] }} transition={{ duration: 90, repeat: Infinity, ease: "linear" }} style={{ transformOrigin: "187px 146px" }} />
        <motion.ellipse cx="187" cy="146" rx="100" ry="123" fill="none" stroke="url(#atlasOrbit)" strokeOpacity=".22" strokeDasharray="3 9" animate={{ rotate: [360, 0] }} transition={{ duration: 75, repeat: Infinity, ease: "linear" }} style={{ transformOrigin: "187px 146px" }} />
        <path d="M75 110 133 138 187 81 235 127 300 94M91 195 142 154 191 210 246 161 292 205M133 138 142 154M187 81 191 210M235 127 246 161M75 110 91 195M300 94 292 205" fill="none" stroke="url(#atlasOrbit)" strokeOpacity=".32" strokeWidth="1" />
        {nodes.map(([cx, cy], index) => (
          <motion.g key={`${cx}-${cy}`} initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.18 + index * 0.055, type: "spring", stiffness: 180, damping: 16 }} style={{ transformOrigin: `${cx}px ${cy}px` }}>
            <circle cx={cx} cy={cy} r={index === 2 ? 5 : 3.2} fill={index % 2 ? "#79b7ff" : "#c2aaff"} opacity={index === 2 ? 1 : 0.78} />
            <circle cx={cx} cy={cy} r={index === 2 ? 12 : 8} fill="none" stroke={index % 2 ? "#79b7ff" : "#c2aaff"} strokeOpacity=".26" />
          </motion.g>
        ))}
        <motion.circle cx="187" cy="146" r="44" fill="url(#atlasCore)" animate={{ scale: [0.95, 1.06, 0.95], opacity: [0.8, 1, 0.8] }} transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }} style={{ transformOrigin: "187px 146px" }} />
        <circle cx="187" cy="146" r="29" fill="#14162e" stroke="#b69aff" strokeOpacity=".52" />
        <circle cx="187" cy="146" r="24" fill="url(#atlasCore)" />
        <motion.circle cx="125" cy="67" r="2" fill="#d5c7ff" animate={{ opacity: [0.25, 1, 0.25], scale: [0.8, 1.4, 0.8] }} transition={{ duration: 3, repeat: Infinity }} />
        <motion.circle cx="272" cy="116" r="2" fill="#9bd1ff" animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 2.3, repeat: Infinity, delay: 0.6 }} />
      </motion.svg>
      <div className="absolute bottom-7 left-1/2 z-20 flex -translate-x-1/2 items-center gap-5 rounded-2xl border border-white/[0.09] bg-[#0b1020]/80 px-5 py-3 shadow-[0_18px_45px_rgba(0,0,0,0.28)] backdrop-blur-xl">
        <div><p className="font-mono text-lg font-medium tracking-tight text-white">{overview?.documents.ready.toLocaleString() ?? "—"}</p><p className="mt-0.5 text-[9px] uppercase tracking-[0.13em] text-slate-500">Indexed sources</p></div>
        <span className="h-7 w-px bg-white/10" />
        <div><p className="font-mono text-lg font-medium tracking-tight text-white">{overview?.index.chunks.toLocaleString() ?? "—"}</p><p className="mt-0.5 text-[9px] uppercase tracking-[0.13em] text-slate-500">Passages</p></div>
        <span className={`mb-auto mt-1 h-1.5 w-1.5 rounded-full ${connected ? "signal-pulse bg-emerald-300" : "bg-slate-500"}`} />
      </div>
    </div>
  );
}
