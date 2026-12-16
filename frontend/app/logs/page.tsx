"use client";

import { motion } from "framer-motion";
import { Activity, Terminal } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, EmptyState, ErrorState, LoadingState, Panel, ProgressBar, SectionTitle, StatusPill, LevelPill } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDateTime, formatMs } from "@/lib/format";
import { usePolling } from "@/lib/hooks";

const LEVELS = ["all", "info", "warning", "error"] as const;

export default function LogsPage() {
  const [level, setLevel] = useState<(typeof LEVELS)[number]>("all");
  const jobs = usePolling(() => api.jobs(60), 2500);
  const logs = usePolling(() => api.logs(level === "all" ? undefined : level), 2500);

  useEffect(() => {
    logs.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);

  const jobRows = jobs.data?.jobs ?? [];
  const logRows = logs.data?.logs ?? [];
  const running = jobRows.filter((job) => job.status === "queued" || job.status === "running").length;

  return (
    <div className="space-y-6">
      <SectionTitle
        title="Processing"
        subtitle={`Background ingestion jobs and their logs. Refreshes automatically${running ? ` · ${running} job(s) active` : ""}.`}
      />

      <Panel className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
          <h2 className="flex items-center gap-2 text-sm font-medium text-white">
            <Activity className="h-4 w-4 text-accent-soft" /> Job status
          </h2>
          <span className="text-xs text-slate-500">{jobRows.length} recent job(s)</span>
        </div>
        {jobs.loading && !jobs.data && <LoadingState label="Loading jobs…" />}
        {jobs.error && !jobs.data && <div className="p-5"><ErrorState message={jobs.error} onRetry={jobs.refresh} /></div>}
        {jobs.data && jobRows.length === 0 && (
          <EmptyState title="No jobs yet" description="Each uploaded document creates a processing job that appears here." />
        )}
        {jobRows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-slate-500">
                <tr className="border-b border-white/[0.05]">
                  <th className="px-5 py-3 font-medium">Document</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 w-48 font-medium">Progress</th>
                  <th className="px-5 py-3 text-right font-medium">Duration</th>
                  <th className="px-5 py-3 font-medium">Created</th>
                </tr>
              </thead>
              <tbody>
                {jobRows.map((job) => {
                  const display = job.status === "succeeded" ? "ready" : job.status === "running" ? "processing" : job.status === "queued" ? "queued" : "failed";
                  return (
                    <tr key={job.id} className="border-b border-white/[0.04]">
                      <td className="px-5 py-3">
                        <p className="max-w-[260px] truncate text-slate-200" title={job.filename ?? ""}>
                          {job.filename ?? "Deleted document"}
                        </p>
                        {job.error && <p className="max-w-[300px] truncate text-xs text-rose-300" title={job.error}>{job.error}</p>}
                        <p className="font-mono text-[10px] text-slate-600">{job.id.slice(0, 12)}</p>
                      </td>
                      <td className="px-5 py-3">
                        <StatusPill status={display} />
                      </td>
                      <td className="px-5 py-3">
                        <ProgressBar value={job.progress} />
                        <span className="mt-1 block text-[11px] text-slate-500">{job.progress}%</span>
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums text-slate-400">{formatMs(job.duration_ms)}</td>
                      <td className="px-5 py-3 text-slate-400">{formatDateTime(job.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
          <h2 className="flex items-center gap-2 text-sm font-medium text-white">
            <Terminal className="h-4 w-4 text-accent-soft" /> Processing log
          </h2>
          <div className="flex gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
            {LEVELS.map((option) => (
              <Button
                key={option}
                variant="ghost"
                className={`!px-2.5 !py-1 text-xs ${level === option ? "bg-white/10 text-white" : ""}`}
                onClick={() => setLevel(option)}
              >
                {option}
              </Button>
            ))}
          </div>
        </div>
        <div className="max-h-[480px] overflow-y-auto font-mono text-xs">
          {logs.loading && !logs.data && <LoadingState label="Loading logs…" />}
          {logs.error && !logs.data && <div className="p-5"><ErrorState message={logs.error} onRetry={logs.refresh} /></div>}
          {logs.data && logRows.length === 0 && <EmptyState title="No log entries" description="Processing and deletion events are recorded here." />}
          <ul>
            {logRows.map((entry) => (
              <motion.li
                key={entry.seq}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="grid grid-cols-[150px_80px_1fr] items-start gap-3 border-b border-white/[0.03] px-5 py-2 hover:bg-white/[0.02]"
              >
                <span className="text-slate-500">{formatDateTime(entry.created_at)}</span>
                <LevelPill level={entry.level} />
                <span className="break-words text-slate-300">{entry.message}</span>
              </motion.li>
            ))}
          </ul>
        </div>
      </Panel>
    </div>
  );
}
