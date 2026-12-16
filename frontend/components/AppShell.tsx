"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  BarChart3,
  BookOpen,
  FileStack,
  FolderKanban,
  LayoutDashboard,
  Menu,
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
  { href: "/settings", label: "Settings", icon: Settings2 },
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
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3 text-xs text-slate-400">
    <div className="flex items-center gap-2 text-emerald-300">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.7)]" /> System connected
      </div>
    <p className="mt-2 truncate" title={data.embedding.active}>
      Index engine <span className="text-slate-300">{data.embedding.active}</span>
      </p>
      <p className="mt-1">
      Answers <span className="text-slate-300">{data.answer_modes.llm ? "AI model" : "Local"}</span>
      </p>
      {data.embedding.fallback_reason && <p className="mt-1 text-amber-300/90">Fallback active</p>}
    </div>
  );
}

function Navigation({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-1">
      {NAV.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
              active ? "text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
            }`}
          >
            {active && (
              <motion.span
                layoutId="nav-active"
                className="absolute inset-0 rounded-xl bg-white/[0.07] ring-1 ring-white/10"
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
              />
            )}
            <Icon className={`relative h-4 w-4 ${active ? "text-accent-soft" : ""}`} />
            <span className="relative">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-3 px-2">
      <div className="relative flex h-10 w-10 items-center justify-center rounded-[14px] border border-violet-300/20 bg-gradient-to-br from-violet-500/25 via-indigo-500/20 to-blue-500/20 shadow-[0_8px_24px_rgba(90,83,220,0.18)]">
        <BookOpen className="h-[18px] w-[18px] text-violet-100" />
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

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-[258px] shrink-0 flex-col justify-between border-r border-white/[0.065] bg-[#0c1020]/90 px-4 py-6 backdrop-blur-2xl lg:flex">
        <div className="space-y-9">
          <Brand />
          <div>
            <p className="eyebrow mb-3 px-3">Workspace</p>
            <Navigation pathname={pathname} />
          </div>
          <Link href="/search" className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 text-xs text-slate-400 transition hover:border-violet-300/20 hover:text-white">
            <Search className="h-3.5 w-3.5" />
            Passage search
            <span className="ml-auto rounded-md border border-white/10 px-1.5 py-0.5 font-mono text-[10px]">↗</span>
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
              </div>
              <SystemStatus />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.06] bg-[#0b0e19]/80 px-4 py-3 backdrop-blur-xl lg:static lg:border-0 lg:bg-transparent lg:px-8 lg:pt-6">
          <div className="flex items-center gap-3">
            <button onClick={() => setMenuOpen(true)} className="rounded-lg p-2 text-slate-300 hover:bg-white/5 lg:hidden" aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden"><Brand /></div>
            <div className="hidden items-center gap-2 text-xs text-slate-500 lg:flex">
              <span>Atlas</span><span className="text-slate-700">/</span>
              <span className="text-slate-300">{NAV.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))?.label ?? (pathname === "/search" ? "Passage search" : "Workspace")}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-violet-300/10 bg-violet-300/[0.04] px-3 py-1.5 text-[11px] text-violet-100/80">
            <Sparkles className="h-3 w-3" />
            Research workspace
          </div>
        </header>
        <main className="flex-1 px-4 pb-10 pt-5 sm:px-8 lg:px-10 lg:pt-5">
          <motion.div key={pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
