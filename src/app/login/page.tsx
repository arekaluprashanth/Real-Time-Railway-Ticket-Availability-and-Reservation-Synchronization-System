"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2, Lock, ShieldCheck } from "lucide-react";
import { useRailSync } from "@/components/RailSyncProvider";

const DEMO_ACCOUNTS = [
  {
    label: "Passenger",
    email: "passenger@railsync.in",
    password: "Passenger@123",
    desc: "Search trains, reserve seats, view PNR & cancel tickets",
  },
  {
    label: "Administrator",
    email: "admin@railsync.in",
    password: "Admin@123",
    desc: "Manage trains, quotas, users, live traffic & simulators",
  },
  {
    label: "System Auditor",
    email: "auditor@railsync.in",
    password: "Auditor@123",
    desc: "Latency metrics, concurrency stress tests & ML scorecards",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { setUser, pushToast } = useRailSync();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const performLogin = async (loginEmail: string, loginPassword: string) => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Sign in failed");

      setUser(json.user);
      pushToast({
        tone: "success",
        title: `Welcome, ${json.user.name}`,
        description: `Signed in as ${json.user.role.replace("ROLE_", "")}.`,
      });

      if (json.user.role === "ROLE_ADMIN") {
        router.push("/admin");
      } else if (json.user.role === "ROLE_AUDITOR") {
        router.push("/auditor");
      } else {
        router.push("/");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-2xl border border-slate-800 bg-[#10151e] p-6 shadow-2xl">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-400">
            <Lock className="h-4 w-4" />
          </span>
          <div>
            <h1 className="text-lg font-bold text-white">Sign In to RailSync</h1>
            <p className="text-xs text-slate-400">
              JWT (15m) + HTTP-only Refresh Cookie · Bcrypt-12
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            performLogin(email, password);
          }}
          className="mt-6 space-y-4"
        >
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@railsync.in"
              className="w-full rounded-xl border border-slate-700 bg-[#090c11] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-700 bg-[#090c11] py-2.5 pr-10 pl-3.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label="Toggle password visibility"
                className="absolute top-2.5 right-3 text-slate-400 hover:text-slate-200"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign In
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-slate-400">
          New passenger?{" "}
          <Link
            href="/register"
            className="font-semibold text-sky-400 hover:text-sky-300"
          >
            Create an account
          </Link>
        </p>

        {/* Quick Demo Role Accounts for Evaluation */}
        <div className="mt-6 border-t border-slate-800 pt-5">
          <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            One-Click Demo Role Sign-In
          </div>
          <div className="space-y-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                disabled={loading}
                onClick={() => {
                  setEmail(acc.email);
                  setPassword(acc.password);
                  performLogin(acc.email, acc.password);
                }}
                className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#0b0f16] px-3.5 py-2.5 text-left transition hover:border-sky-500/50 hover:bg-[#131a26] disabled:opacity-50"
              >
                <div>
                  <p className="text-xs font-semibold text-white">{acc.label}</p>
                  <p className="text-[11px] text-slate-400">{acc.desc}</p>
                </div>
                <span className="font-mono-tabular rounded bg-slate-800 px-2 py-1 text-[10px] font-semibold text-sky-300">
                  Login
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
