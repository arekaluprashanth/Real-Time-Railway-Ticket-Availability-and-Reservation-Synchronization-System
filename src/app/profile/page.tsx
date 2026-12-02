"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Save, UserCircle2 } from "lucide-react";
import { useRailSync } from "@/components/RailSyncProvider";

export default function ProfilePage() {
  const { user, authLoading, setUser, pushToast } = useRailSync();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setPhone(user.phone ?? "");
    }
  }, [user]);

  if (authLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-[#10151e] p-8 text-center">
        <UserCircle2 className="mx-auto h-10 w-10 text-slate-500" />
        <h1 className="mt-3 text-lg font-bold text-white">Sign In Required</h1>
        <p className="mt-1 text-xs text-slate-400">
          Sign in to view or update your RailSync profile.
        </p>
        <Link
          href="/login"
          className="mt-4 inline-block rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950"
        >
          Go to Sign In
        </Link>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/v1/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone: phone || null }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Update failed");
      setUser(json.user);
      pushToast({
        tone: "success",
        title: "Profile Updated",
        description: "Your passenger profile details were saved.",
      });
    } catch (err) {
      pushToast({
        tone: "danger",
        title: "Save failed",
        description: err instanceof Error ? err.message : "Try again",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg py-6">
      <div className="rounded-2xl border border-slate-800 bg-[#10151e] p-6">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <UserCircle2 className="h-9 w-9 text-sky-400" />
            <div>
              <h1 className="text-lg font-bold text-white">Profile Settings</h1>
              <p className="font-mono-tabular text-xs text-slate-400">
                {user.email} · {user.role}
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Full Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#090c11] px-3.5 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Phone Number
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full rounded-xl border border-slate-700 bg-[#090c11] px-3.5 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Changes
          </button>
        </form>
      </div>
    </div>
  );
}
