"use client";

import { motion } from "framer-motion";
import { BarChart3, Clock, FlaskConical, Play, Plus, Trash2, Users } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button, EmptyState, ErrorState, LoadingState, Panel, SectionTitle, Skeleton, StatCard } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDateTime, formatDay, formatMs, formatNumber, formatPercent } from "@/lib/format";
import { usePolling } from "@/lib/hooks";
import type { EvalRun } from "@/lib/types";

const RANGES = [7, 30, 90] as const;
const tooltipStyle = {
  backgroundColor: "#0d1424",
  border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: 12,
  fontSize: 12,
  color: "#e2e8f0",
};
const PIE_COLORS = ["#6366f1", "#22d3ee", "#f59e0b", "#f43f5e", "#34d399"];

export default function AnalyticsPage() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const report = usePolling(() => api.analytics(days), null);
  const evaluationCases = usePolling(api.evalCases, null);
  const evaluationRuns = usePolling(api.evalRuns, null);
  const documentList = usePolling(api.documents, null);

  useEffect(() => {
    report.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);

  const [runError, setRunError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [activeRun, setActiveRun] = useState<EvalRun | null>(null);

  const [query, setQuery] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [expectRefusal, setExpectRefusal] = useState(false);
  const [caseError, setCaseError] = useState<string | null>(null);
  const [savingCase, setSavingCase] = useState(false);

  // Documents that can be used as evaluation targets (only fully indexed ones).
  const readyDocuments = useMemo(
    () => (documentList.data?.documents ?? []).filter((doc) => doc.status === "ready").map((doc) => ({ id: doc.id, filename: doc.filename })),
    [documentList.data],
  );

  const { data } = report;
  const chartData = useMemo(() => (data ? data.daily.map((point) => ({ ...point, label: formatDay(point.date) })) : []), [data]);

  const submitCase = async (event: FormEvent) => {
    event.preventDefault();
    setCaseError(null);
    setSavingCase(true);
    try {
      await api.createEvalCase({
        query: query.trim(),
        expected_document_id: expectRefusal ? null : documentId || null,
        expect_refusal: expectRefusal,
      });
      setQuery("");
      setDocumentId("");
      setExpectRefusal(false);
      evaluationCases.refresh();
    } catch (err) {
      setCaseError(err instanceof Error ? err.message : "Could not save the case");
    } finally {
      setSavingCase(false);
    }
  };

  const removeCase = async (id: string) => {
    try {
      await api.deleteEvalCase(id);
      evaluationCases.refresh();
    } catch (err) {
      setCaseError(err instanceof Error ? err.message : "Could not delete the case");
    }
  };

  const runEvaluation = async () => {
    setRunning(true);
    setRunError(null);
    try {
      const run = await api.runEvaluation();
      setActiveRun(run);
      evaluationRuns.refresh();
    } catch (err) {
      setRunError(err instanceof Error ? err.message : "Evaluation failed");
    } finally {
      setRunning(false);
    }
  };

  const shownRun = activeRun ?? evaluationRuns.data?.runs[0] ?? null;
  const cases = evaluationCases.data?.cases ?? [];

  return (
    <div className="space-y-8">
      <SectionTitle
        title="Analytics"
        subtitle="Usage, latency and retrieval quality, all computed from stored query logs and evaluation runs."
        actions={
          <div className="flex rounded-xl border border-white/10 bg-white/[0.03] p-1">
            {RANGES.map((range) => (
              <button
                key={range}
                onClick={() => setDays(range)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  days === range ? "bg-white/10 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                {range} days
              </button>
            ))}
          </div>
        }
      />

      {report.loading && !report.data && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-28" />
          ))}
        </div>
      )}
      {report.error && !report.data && <ErrorState message={report.error} onRetry={report.refresh} />}

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard index={0} icon={BarChart3} label="Queries" value={formatNumber(data.overview.queries.total)} hint={`${formatNumber(data.overview.queries.refused)} refused`} />
            <StatCard index={1} icon={Clock} label="Avg latency" value={formatMs(data.overview.queries.avg_latency_ms)} hint={`p95 ${formatMs(data.overview.queries.p95_latency_ms)}`} />
            <StatCard index={2} icon={FlaskConical} label="Refusal rate" value={formatPercent(data.overview.queries.refusal_rate)} hint="Questions outside the documents" />
            <StatCard index={3} icon={Users} label="Conversations" value={formatNumber(data.overview.conversations)} hint={`${formatNumber(data.overview.messages)} messages`} />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Panel className="p-5 xl:col-span-2">
              <h2 className="text-sm font-medium text-white">Queries & refusals</h2>
              <p className="text-xs text-slate-500">Per UTC day</p>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ left: -10, right: 10, top: 10 }}>
                    <defs>
                      <linearGradient id="analyticsFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                    <YAxis allowDecimals={false} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12, color: "#94a3b8" }} />
                    <Area type="monotone" dataKey="queries" name="Queries" stroke="#22d3ee" fill="url(#analyticsFill)" strokeWidth={2} />
                    <Area type="monotone" dataKey="refused" name="Refused" stroke="#f43f5e" fill="transparent" strokeWidth={1.5} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel className="p-5">
              <h2 className="text-sm font-medium text-white">Latency trend</h2>
              <p className="text-xs text-slate-500">Average ms per day (days with traffic)</p>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ left: -10, right: 10, top: 10 }}>
                    <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                    <XAxis dataKey="label" hide />
                    <YAxis tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(value) => formatMs(Number(value))} />
                    <Line type="monotone" dataKey="avg_latency_ms" name="Avg latency" stroke="#818cf8" strokeWidth={2} dot={{ r: 3, fill: "#818cf8", strokeWidth: 0 }} connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Panel className="p-5">
              <h2 className="text-sm font-medium text-white">Documents by type</h2>
              {data.breakdowns.documents_by_type.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">No documents uploaded yet.</p>
              ) : (
                <div className="mt-4 h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.breakdowns.documents_by_type.map((row) => ({ type: row.file_type.toUpperCase(), documents: row.n, chunks: row.chunks }))} margin={{ left: -20, right: 8 }}>
                      <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                      <XAxis dataKey="type" tick={{ fill: "#64748b", fontSize: 12 }} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
                      <Bar dataKey="documents" name="Documents" fill="#6366f1" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="chunks" name="Chunks" fill="#22d3ee" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Panel>

            <Panel className="p-5">
              <h2 className="text-sm font-medium text-white">Query modes</h2>
              {data.breakdowns.query_modes.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">No queries recorded yet.</p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {data.breakdowns.query_modes.map((row, index) => {
                    const share = data.overview.queries.total ? row.n / data.overview.queries.total : 0;
                    return (
                      <li key={row.mode}>
                        <div className="mb-1 flex justify-between text-xs text-slate-400">
                          <span className="capitalize">{row.mode}</span>
                          <span>
                            {formatNumber(row.n)} · {formatPercent(share, 0)}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
                          <motion.div
                            className="h-full rounded-full"
                            style={{ backgroundColor: PIE_COLORS[index % PIE_COLORS.length] }}
                            initial={{ width: 0 }}
                            animate={{ width: `${share * 100}%` }}
                            transition={{ duration: 0.6 }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            <Panel className="p-5">
              <h2 className="text-sm font-medium text-white">Most asked questions</h2>
              {data.breakdowns.top_queries.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">Questions appear here once people search or chat.</p>
              ) : (
                <ul className="mt-4 divide-y divide-white/[0.05]">
                  {data.breakdowns.top_queries.map((row) => (
                    <li key={row.query} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="truncate text-slate-300" title={row.query}>
                        {row.query}
                      </span>
                      <span className="shrink-0 rounded-md bg-white/[0.05] px-2 py-0.5 text-xs text-slate-400">×{row.n}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </>
      )}

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Retrieval evaluation</h2>
          <p className="text-sm text-slate-400">
            Label test questions with the document that should answer them, or mark questions the documents should refuse. Running the
            evaluation measures hit rate, mean reciprocal rank and refusal accuracy against the live index.
          </p>
        </div>

        <div className="grid gap-4 xl:grid-cols-5">
          <Panel className="p-5 xl:col-span-2">
            <h3 className="mb-4 text-sm font-medium text-white">Add a test case</h3>
            <form onSubmit={submitCase} className="space-y-3">
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Test question" className="w-full" maxLength={1000} required aria-label="Test question" />
              <select
                value={documentId}
                onChange={(event) => setDocumentId(event.target.value)}
                disabled={expectRefusal}
                className="w-full"
                aria-label="Expected source document"
              >
                <option value="">{expectRefusal ? "Not applicable (should refuse)" : "Choose the source document…"}</option>
                {readyDocuments.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.filename}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-sm text-slate-300">
                <input type="checkbox" checked={expectRefusal} onChange={(event) => setExpectRefusal(event.target.checked)} className="h-4 w-4 accent-indigo-500" />
                The documents should refuse this question
              </label>
              {caseError && <ErrorState message={caseError} onRetry={() => setCaseError(null)} />}
              <Button type="submit" variant="primary" disabled={savingCase || !query.trim() || (!expectRefusal && !documentId)}>
                <Plus className="h-4 w-4" /> {savingCase ? "Saving…" : "Add case"}
              </Button>
            </form>
            {readyDocuments.length === 0 && !expectRefusal && (
              <p className="mt-3 text-xs text-slate-500">Upload and process a document first to choose a source.</p>
            )}
          </Panel>

          <Panel className="overflow-hidden xl:col-span-3">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
              <h3 className="text-sm font-medium text-white">Test cases ({cases.length})</h3>
              <Button variant="primary" onClick={runEvaluation} disabled={running || cases.length === 0}>
                <Play className="h-4 w-4" /> {running ? "Running…" : "Run evaluation"}
              </Button>
            </div>
            {evaluationCases.loading && !evaluationCases.data && <LoadingState label="Loading cases…" />}
            {evaluationCases.error && !evaluationCases.data && <div className="p-5"><ErrorState message={evaluationCases.error} onRetry={evaluationCases.refresh} /></div>}
            {evaluationCases.data && cases.length === 0 && (
              <EmptyState icon={FlaskConical} title="No test cases yet" description="Add a question and the document that should answer it." />
            )}
            {cases.length > 0 && (
              <ul className="divide-y divide-white/[0.05]">
                {cases.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-slate-200">{item.query}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {item.expect_refusal
                          ? "Expected: refusal"
                          : item.expected_filename
                            ? `Expected source: ${item.expected_filename}`
                            : "Source document was deleted"}
                      </p>
                    </div>
                    <button onClick={() => removeCase(item.id)} aria-label="Delete case" className="rounded-lg p-2 text-slate-500 hover:bg-rose-500/10 hover:text-rose-300">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {runError && <div className="p-5"><ErrorState message={runError} onRetry={() => setRunError(null)} /></div>}
          </Panel>
        </div>

        {shownRun && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <Panel className="space-y-5 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-medium text-white">Latest run · {formatDateTime(shownRun.created_at)}</h3>
                <span className="text-xs text-slate-500">
                  {shownRun.total_cases} case(s) · avg latency {formatMs(shownRun.avg_latency_ms)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Metric label="Hit rate" value={formatPercent(shownRun.hit_rate)} />
                <Metric label="Mean reciprocal rank" value={shownRun.mrr === null ? "—" : shownRun.mrr.toFixed(3)} />
                <Metric label="Refusal accuracy" value={formatPercent(shownRun.refusal_accuracy)} />
                <Metric label="Passed" value={`${shownRun.details.filter((d) => d.passed).length} / ${shownRun.details.length}`} />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wider text-slate-500">
                    <tr className="border-b border-white/[0.05]">
                      <th className="py-2 font-medium">Question</th>
                      <th className="py-2 font-medium">Expected</th>
                      <th className="py-2 text-right font-medium">Rank</th>
                      <th className="py-2 text-right font-medium">Top relevance</th>
                      <th className="py-2 text-right font-medium">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownRun.details.map((detail) => (
                      <tr key={detail.case_id} className="border-b border-white/[0.03]">
                        <td className="max-w-[260px] truncate py-2.5 text-slate-300" title={detail.query}>
                          {detail.query}
                        </td>
                        <td className="py-2.5 text-slate-400">{detail.expect_refusal ? "Refusal" : detail.expected_filename ?? "—"}</td>
                        <td className="py-2.5 text-right tabular-nums text-slate-300">{detail.rank ?? "—"}</td>
                        <td className="py-2.5 text-right tabular-nums text-slate-300">{detail.top_relevance.toFixed(3)}</td>
                        <td className="py-2.5 text-right">
                          <span className={`rounded-md px-2 py-0.5 text-xs ring-1 ${detail.passed ? "bg-emerald-400/10 text-emerald-300 ring-emerald-400/30" : "bg-rose-500/10 text-rose-300 ring-rose-500/30"}`}>
                            {detail.passed ? "pass" : "fail"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </motion.div>
        )}
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/[0.05] bg-white/[0.02] p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-semibold text-white">{value}</p>
    </div>
  );
}
