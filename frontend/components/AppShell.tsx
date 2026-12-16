"use client";

import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import {
  Activity,
  BarChart3,
  BookOpen,
  FileStack,
  FolderKanban,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  Search,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { usePolling } from "@/lib/hooks";

const NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/chat", label: "AI Search", icon: Search },
  { href: "/documents", label: "Document library", icon: FileStack },
  { href: "/collections", label: "Collections", icon: FolderKanban },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
];

function SystemStatus() {
  const health = usePolling(api.health, 30000);
  if (health.error && !health.data) {
    return (
      <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-xs text-rose-200">
        <p className="font-medium">API connection unavailable</p>
        <p className="mt-1 text-rose-300/80">Check the local service and retry.</p>
      </div>
    );
  }
  if (!health.data) return <div className="h-16 animate-pulse rounded-xl bg-white/[0.04]" />;
  const data = health.data;
  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/[0.075] bg-gradient-to-br from-white/[0.045] to-white/[0.015] p-3.5 text-xs text-slate-400">
    <div className="absolute -right-7 -top-8 h-20 w-20 rounded-full bg-violet-400/[0.09] blur-2xl" />
    <div className="relative flex items-center gap-2 text-emerald-200">
      <span className="signal-pulse h-1.5 w-1.5 rounded-full bg-emerald-300" /> System connected
      </div>
    <p className="relative mt-3 truncate text-[11px]" title={data.embedding.active}>
      INDEX ENGINE <span className="ml-1 text-slate-200">{data.embedding.active}</span>
      </p>
      <p className="relative mt-1 text-[11px]">
      ANSWER MODE <span className="ml-1 text-slate-200">{data.answer_modes.llm ? "AI model" : "Local"}</span>
      </p>
      {data.embedding.fallback_reason && <p className="mt-1 text-amber-300/90">Fallback active</p>}
    </div>
  );
}

function Navigation({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-1" aria-label="Workspace navigation">
      {NAV.map((item, index) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] transition ${
              active ? "text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
            }`}
          >
            {active && (
              <motion.span
                layoutId="nav-active"
                className="absolute inset-0 rounded-xl border border-violet-200/[0.12] bg-gradient-to-r from-violet-300/[0.11] via-indigo-300/[0.055] to-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.035)]"
                transition={{ type: "spring", stiffness: 360, damping: 30 }}
              />
            )}
            <motion.span className="relative flex h-7 w-7 items-center justify-center rounded-lg transition-colors" whileHover={{ scale: 1.08, rotate: active ? 0 : -4 }}>
              <Icon className={`h-[15px] w-[15px] ${active ? "text-violet-200" : "text-slate-500 transition-colors group-hover:text-slate-200"}`} />
            </motion.span>
            <span className="relative flex-1">{item.label}</span>
            {active && <motion.span layoutId="nav-dot" className="relative h-1.5 w-1.5 rounded-full bg-violet-300 shadow-[0_0_10px_rgba(182,154,255,0.8)]" transition={{ type: "spring", stiffness: 360, damping: 30 }} />}
            {!active && index === 1 && <span className="relative rounded-md border border-white/[0.07] px-1.5 py-0.5 font-mono text-[9px] text-slate-600">AI</span>}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-3 px-2">
      <div className="group relative flex h-10 w-10 items-center justify-center rounded-[14px] border border-violet-300/20 bg-gradient-to-br from-violet-500/25 via-indigo-500/20 to-blue-500/20 shadow-[0_8px_24px_rgba(90,83,220,0.18)]">
        <span className="absolute inset-[-4px] rounded-[17px] border border-violet-200/[0.06] transition-transform duration-700 group-hover:rotate-45 group-hover:scale-110" />
        <BookOpen className="relative h-[18px] w-[18px] text-violet-100 transition-transform duration-500 group-hover:scale-110" />
        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-sky-300 ring-2 ring-ink-900" />
      </div>
      <div>
        <p className="text-sm font-semibold tracking-tight text-white">Atlas Search</p>
        <p className="text-[10px] tracking-wide text-slate-500">RESEARCH WORKSPACE</p>
      </div>
    </div>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const health = usePolling(api.health, 30000);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-[268px] shrink-0 flex-col justify-between border-r border-white/[0.065] bg-[linear-gradient(180deg,rgba(13,16,31,0.98),rgba(9,12,22,0.96))] px-4 py-6 backdrop-blur-2xl lg:flex">
        <div className="space-y-8">
          <div className="flex items-center justify-between"><Brand /><PanelLeftClose className="h-4 w-4 text-slate-700" /></div>
          <div>
            <div className="mb-3 flex items-center justify-between px-3">
              <p className="eyebrow">Workspace</p>
              <span className="font-mono text-[9px] text-slate-700">01 — 05</span>
            </div>
            <Navigation pathname={pathname} />
          </div>
          <div className="space-y-2">
            <p className="eyebrow px-3">Manage</p>
            <Link href="/logs" className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] transition ${pathname === "/logs" ? "border border-violet-200/[0.1] bg-violet-300/[0.075] text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"}`}>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg"><Activity className="h-[15px] w-[15px] text-slate-500 group-hover:text-slate-200" /></span>
              Processing activity
            </Link>
            <Link href="/settings" className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] transition ${pathname === "/settings" ? "border border-violet-200/[0.1] bg-violet-300/[0.075] text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"}`}>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg"><Settings2 className="h-[15px] w-[15px] text-slate-500 group-hover:text-slate-200" /></span>
              Settings
            </Link>
          </div>
          <Link href="/search" className="group flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 text-xs text-slate-400 transition hover:border-violet-300/20 hover:bg-violet-300/[0.035] hover:text-white">
            <Search className="h-3.5 w-3.5 text-violet-200/80" />
            Passage search
            <span className="ml-auto rounded-md border border-white/10 px-1.5 py-0.5 font-mono text-[10px] transition group-hover:border-violet-200/20">↗</span>
          </Link>
        </div>
        <SystemStatus />
      </aside>

      <AnimatePresence>
        {menuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <motion.div
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMenuOpen(false)}
            />
            <motion.aside
              className="absolute inset-y-0 left-0 flex w-72 flex-col justify-between border-r border-white/[0.08] bg-[#0c1020] p-4"
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: "spring", stiffness: 320, damping: 34 }}
            >
              <div className="space-y-8">
                <div className="flex items-center justify-between">
                  <Brand />
                  <button onClick={() => setMenuOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-white/5" aria-label="Close menu">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <Navigation pathname={pathname} onNavigate={() => setMenuOpen(false)} />
                <div className="mt-5 space-y-1 border-t border-white/[0.06] pt-4">
                  <Link href="/logs" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-400 hover:bg-white/[0.04] hover:text-white"><Activity className="h-4 w-4" /> Processing activity</Link>
                  <Link href="/settings" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-400 hover:bg-white/[0.04] hover:text-white"><Settings2 className="h-4 w-4" /> Settings</Link>
                </div>
              </div>
              <SystemStatus />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.06] bg-[#0b0e19]/80 px-4 py-3 backdrop-blur-xl lg:static lg:border-0 lg:bg-transparent lg:px-9 lg:pt-6">
          <div className="flex items-center gap-3">
            <button onClick={() => setMenuOpen(true)} className="rounded-lg p-2 text-slate-300 hover:bg-white/5 lg:hidden" aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden"><Brand /></div>
            <div className="hidden items-center gap-2 text-xs text-slate-500 lg:flex">
              <span className="font-mono tracking-widest text-slate-600">ATLAS</span><span className="text-slate-700">/</span>
              <span className="text-slate-300">{NAV.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))?.label ?? (pathname === "/search" ? "Passage search" : pathname === "/logs" ? "Processing activity" : "Settings")}</span>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Link href="/search" className="hidden items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2 text-[11px] text-slate-400 transition hover:border-violet-200/20 hover:text-white sm:flex"><Search className="h-3.5 w-3.5" />Quick search<span className="ml-2 rounded border border-white/10 px-1.5 py-0.5 font-mono text-[9px] text-slate-500">⌕</span></Link>
            <div className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] ${health.data ? "border-emerald-300/10 bg-emerald-300/[0.035] text-emerald-100/80" : health.error ? "border-rose-300/10 bg-rose-300/[0.035] text-rose-100/80" : "border-white/[0.07] bg-white/[0.025] text-slate-400"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${health.data ? "signal-pulse bg-emerald-300" : health.error ? "bg-rose-300" : "animate-pulse bg-slate-400"}`} />
              <span className="hidden sm:inline">{health.data ? "API connected" : health.error ? "API offline" : "Connecting"}</span>
            </div>
          </div>
        </header>
        <main className="relative flex-1 px-4 pb-10 pt-5 sm:px-8 lg:px-10 lg:pt-6">
          <motion.div key={pathname} initial={{ opacity: 0, y: 14, filter: "blur(5px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}>
            {children}
          </motion.div>
        </main>
      </div>
    </div>
    </MotionConfig>
  );
}
