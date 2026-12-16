"use client";

import { motion } from "framer-motion";
import { Activity, Cpu, Database, ExternalLink, Gauge, Info, Server, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { ErrorState, Panel, SectionTitle, Skeleton } from "@/components/ui";
import { API_BASE, api } from "@/lib/api";
import { usePolling } from "@/lib/hooks";

export default function SettingsPage() {
  const health = usePolling(api.health, 30000);
  const config = health.data;

  return (
    <div className="mx-auto max-w-[1100px] space-y-7">
      <SectionTitle title="Settings" subtitle="Service status and runtime capabilities for this Atlas Search instance." />

      {health.loading && !config ? <Skeleton className="h-32" /> : health.error && !config ? <ErrorState message={health.error} onRetry={health.refresh} /> : config ? (
        <>
          <Panel className="surface-card overflow-hidden rounded-[22px]">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.06] p-5 sm:px-6">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-300/15 bg-emerald-300/[0.07] text-emerald-200"><Activity className="h-4 w-4" /></div>
                <div>
                  <h2 className="text-sm font-semibold text-white">Service connection</h2>
                  <p className="mt-1 text-xs text-slate-500">Live status from the backend health endpoint</p>
                </div>
              </div>
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/15 bg-emerald-300/[0.06] px-3 py-1.5 text-xs text-emerald-200"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />{config.status} · v{config.version}</span>
            </div>
            <motion.div initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06 } } }} className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
              <Setting label="API endpoint" value={API_BASE} icon={Server} />
              <Setting label="Embedding engine" value={config.embedding.active} icon={Cpu} />
              <Setting label="Reranker" value={config.reranker.active} icon={Gauge} />
              <Setting label="Answer mode" value={config.answer_modes.llm ? `AI model · ${config.answer_modes.llm_model ?? "configured"}` : "Local extractive"} icon={Database} />
              <Setting label="Maximum upload size" value={`${config.limits.max_upload_mb} MB per file`} icon={Info} />
              <Setting label="Supported file types" value={config.limits.allowed_extensions.join(", ").toUpperCase()} icon={ShieldCheck} />
            </motion.div>
          </Panel>

          {(config.embedding.fallback_reason || config.reranker.fallback_reason) && (
            <Panel className="rounded-2xl border border-amber-300/15 bg-amber-300/[0.035] p-4">
              <p className="text-sm font-medium text-amber-200">A configured engine is using a fallback</p>
              {config.embedding.fallback_reason && <p className="mt-2 text-xs text-amber-100/70">Embedding: {config.embedding.fallback_reason}</p>}
              {config.reranker.fallback_reason && <p className="mt-1 text-xs text-amber-100/70">Reranker: {config.reranker.fallback_reason}</p>}
            </Panel>
          )}

          <Panel className="surface-card rounded-[22px] p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-violet-200" />
              <div>
                <h2 className="text-sm font-semibold text-white">Configuration is managed by the service</h2>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-400">Runtime values above come from the connected backend. This interface does not expose server-side configuration writes; adjust deployment settings in the local environment configuration and restart the service.</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Link href="/logs" className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-200 hover:text-white">View processing logs <ExternalLink className="h-3 w-3" /></Link>
                  <Link href="/analytics" className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-200 hover:text-white">Open analytics <ExternalLink className="h-3 w-3" /></Link>
                </div>
              </div>
            </div>
          </Panel>
        </>
      ) : null}
    </div>
  );
}

function Setting({ label, value, icon: Icon }: { label: string; value: string; icon: typeof Server }) {
  return (
    <motion.div variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }} className="group flex min-w-0 items-start gap-3 rounded-xl border border-white/[0.055] bg-white/[0.015] p-3.5 transition hover:border-violet-200/[0.14] hover:bg-violet-200/[0.025]">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 transition-colors group-hover:text-violet-200" />
      <div className="min-w-0">
        <p className="text-[11px] text-slate-500">{label}</p>
        <p className="mt-1 break-words text-sm text-slate-200">{value || "Not reported"}</p>
      </div>
    </motion.div>
  );
}
