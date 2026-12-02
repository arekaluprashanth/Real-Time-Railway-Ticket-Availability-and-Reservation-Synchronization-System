"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Ticket,
  TrainFront,
  UserCircle2,
  X,
} from "lucide-react";
import { useRailSync } from "./RailSyncProvider";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, syncStatus } = useRailSync();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { href: "/", label: "Search Trains", icon: Search, show: true },
    { href: "/bookings", label: "PNR & Bookings", icon: Ticket, show: true },
    { href: "/ai", label: "AI Insights", icon: BarChart3, show: true },
    {
      href: "/admin",
      label: "Admin",
      icon: ShieldCheck,
      show: user?.role === "ROLE_ADMIN",
    },
    {
      href: "/auditor",
      label: "Auditor",
      icon: Activity,
      show: user?.role === "ROLE_AUDITOR" || user?.role === "ROLE_ADMIN",
    },
  ].filter((item) => item.show);

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    router.push("/");
  };

  return (
    <header className="no-print sticky top-0 z-40 border-b border-slate-800/80 bg-[#090c11]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="group flex items-center gap-2.5 text-slate-100 focus:outline-none"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-400 transition group-hover:border-sky-400/60 group-hover:bg-sky-500/15">
              <TrainFront className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <span className="block text-base font-bold tracking-tight text-white">
                RailSync
              </span>
              <span className="block text-[10px] font-medium tracking-wider text-slate-400 uppercase">
                Live Seat Mesh
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    active
                      ? "bg-slate-800/90 text-white shadow-inner"
                      : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Live Status Indicator (SRS 3.1.1: green connected, yellow reconnecting) */}
          <div
            title={
              syncStatus === "connected"
                ? "Real-time availability SSE stream active (25s heartbeat)"
                : "Reconnecting to real-time sync gateway..."
            }
            className={`flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium ${
              syncStatus === "connected"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-amber-500/30 bg-amber-500/10 text-amber-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                syncStatus === "connected"
                  ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                  : "animate-pulse bg-amber-400"
              }`}
            />
            <span className="hidden sm:inline">
              {syncStatus === "connected" ? "Live Sync" : "Reconnecting"}
            </span>
          </div>

          <div className="hidden items-center gap-2 md:flex">
            {user ? (
              <>
                <Link
                  href="/profile"
                  className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#10151e] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-[#161d29]"
                >
                  <UserCircle2 className="h-4 w-4 text-sky-400" />
                  <span className="max-w-[120px] truncate">{user.name}</span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                    {user.role.replace("ROLE_", "")}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  className="flex items-center gap-1.5 rounded-lg border border-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-400 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-lg border border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800/60"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
                >
                  Register
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="inline-flex items-center justify-center rounded-lg border border-slate-800 p-2 text-slate-300 hover:bg-slate-800 md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-slate-800/80 bg-[#0d121a] px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium ${
                    active
                      ? "bg-slate-800 text-white"
                      : "text-slate-300 hover:bg-slate-800/60"
                  }`}
                >
                  <Icon className="h-4 w-4 text-sky-400" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="mt-4 border-t border-slate-800 pt-4">
            {user ? (
              <div className="flex flex-col gap-2">
                <Link
                  href="/profile"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#10151e] px-3 py-2.5 text-sm text-slate-200"
                >
                  <span className="flex items-center gap-2">
                    <UserCircle2 className="h-4 w-4 text-sky-400" />
                    {user.name}
                  </span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold">
                    {user.role.replace("ROLE_", "")}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center justify-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-300"
                >
                  <LogOut className="h-4 w-4" />
                  Sign Out
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg border border-slate-700 py-2 text-center text-sm font-medium text-slate-200"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg bg-sky-500 py-2 text-center text-sm font-semibold text-slate-950"
                >
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
