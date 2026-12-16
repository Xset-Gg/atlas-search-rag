"use client";

import { motion } from "framer-motion";
import { AlertTriangle, Inbox, Loader2, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import type { DocumentStatus } from "@/lib/types";

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`panel-surface relative rounded-2xl backdrop-blur-xl ${className}`}>
      {children}
    </div>
  );
}

export function SectionTitle({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <motion.div
      className="relative mb-7 flex flex-col gap-4 border-b border-white/[0.055] pb-5 sm:flex-row sm:items-end sm:justify-between"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
    >
      <div>
        <p className="eyebrow mb-2 flex items-center gap-2"><span className="h-px w-5 bg-gradient-to-r from-violet-300 to-blue-300" /> Atlas research workspace</p>
        <h1 className="text-[1.8rem] font-semibold tracking-[-0.045em] text-white sm:text-[2.15rem]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      <span className="pointer-events-none absolute bottom-[-1px] left-0 h-px w-24 bg-gradient-to-r from-violet-300/70 via-blue-300/35 to-transparent" />
    </motion.div>
  );
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
const variantClasses: Record<ButtonVariant, string> = {
  primary: "bg-accent-gradient text-white shadow-glow hover:brightness-110",
  secondary: "border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]",
  ghost: "text-slate-400 hover:bg-white/[0.06] hover:text-white",
  danger: "border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20",
};

export function Button({
  children,
  onClick,
  variant = "secondary",
  disabled,
  type = "button",
  className = "",
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
  title?: string;
}) {
  return (
    <motion.button
      whileHover={disabled ? undefined : { y: -1, scale: 1.015 }}
      whileTap={{ scale: disabled ? 1 : 0.97 }}
      transition={{ type: "spring", stiffness: 430, damping: 26 }}
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${variantClasses[variant]} ${className}`}
    >
      {children}
    </motion.button>
  );
}

const statusStyles: Record<DocumentStatus, string> = {
  queued: "bg-slate-500/15 text-slate-300 ring-slate-500/30",
  processing: "bg-amber-400/10 text-amber-300 ring-amber-400/30",
  ready: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/30",
  failed: "bg-rose-500/10 text-rose-300 ring-rose-500/30",
};

export function StatusPill({ status }: { status: DocumentStatus | string }) {
  const style = statusStyles[status as DocumentStatus] ?? "bg-slate-500/15 text-slate-300 ring-slate-500/30";
  const busy = status === "processing" || status === "queued";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${style}`}>
      {busy && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />}
      {status}
    </span>
  );
}

export function LevelPill({ level }: { level: string }) {
  const style =
    level === "error"
      ? "bg-rose-500/10 text-rose-300 ring-rose-500/30"
      : level === "warning"
        ? "bg-amber-400/10 text-amber-300 ring-amber-400/30"
        : level === "debug"
          ? "bg-slate-500/10 text-slate-400 ring-slate-500/30"
          : "bg-sky-400/10 text-sky-300 ring-sky-400/30";
  return <span className={`rounded-md px-2 py-0.5 font-mono text-[11px] uppercase ring-1 ${style}`}>{level}</span>;
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
      <motion.div
        className="h-full rounded-full bg-accent-gradient"
        initial={false}
        animate={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        transition={{ duration: 0.4 }}
      />
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton-shimmer rounded-xl ${className}`} />;
}

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-sm text-slate-400">
      <Loader2 className="h-4 w-4 animate-spin" /> {label}
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
}: {
  icon?: typeof Inbox;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      className="flex flex-col items-center justify-center px-6 py-14 text-center"
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.05] ring-1 ring-white/10">
        <Icon className="h-5 w-5 text-accent-soft" />
      </div>
      <h3 className="text-base font-medium text-white">{title}</h3>
      {description && <p className="mt-1 max-w-md text-sm text-slate-400">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-rose-500/20 bg-rose-500/5 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
        <p className="text-sm text-rose-200">{message}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </Button>
      )}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  index = 0,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: typeof Inbox;
  index?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.06, duration: 0.35 }}
    >
      <Panel className="relative overflow-hidden p-5">
        <div className="absolute -right-6 -top-6 h-24 w-24 rounded-full bg-accent-gradient opacity-[0.07] blur-2xl" />
        <div className="flex items-start justify-between">
          <p className="text-sm text-slate-400">{label}</p>
          <div className="rounded-lg bg-white/[0.05] p-2 ring-1 ring-white/10">
            <Icon className="h-4 w-4 text-accent-soft" />
          </div>
        </div>
        <p className="mt-3 text-2xl font-semibold tracking-tight text-white">{value}</p>
        {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      </Panel>
    </motion.div>
  );
}
