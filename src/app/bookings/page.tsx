"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Loader2,
  Search,
  Ticket,
  XCircle,
} from "lucide-react";
import { useRailSync } from "@/components/RailSyncProvider";
import { TicketModal } from "@/components/TicketModal";
import type { BookingRecord } from "@/types/railsync";

export default function BookingsPage() {
  const { user, pushToast } = useRailSync();

  const [pnrInput, setPnrInput] = useState("8472910345");
  const [pnrLoading, setPnrLoading] = useState(false);
  const [pnrResult, setPnrResult] = useState<BookingRecord | null>(null);
  const [pnrError, setPnrError] = useState<string | null>(null);

  const [history, setHistory] = useState<BookingRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [selectedTicket, setSelectedTicket] = useState<BookingRecord | null>(null);
  const [cancelPreview, setCancelPreview] = useState<{
    booking: BookingRecord;
    refundAmount: number;
    deductionAmount: number;
    policyNote: string;
  } | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!user) {
      setHistory([]);
      return;
    }
    setHistoryLoading(true);
    try {
      const res = await fetch("/api/v1/bookings/history", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setHistory(data.bookings ?? []);
      }
    } finally {
      setHistoryLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handlePnrLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setPnrError(null);
    setPnrResult(null);
    const clean = pnrInput.trim();
    if (clean.length !== 10) {
      setPnrError("Enter a valid 10-digit PNR number.");
      return;
    }
    setPnrLoading(true);
    try {
      const res = await fetch(`/api/v1/bookings/pnr/${clean}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "PNR not found");
      setPnrResult(json.booking);
    } catch (err) {
      setPnrError(err instanceof Error ? err.message : "Lookup failed");
    } finally {
      setPnrLoading(false);
    }
  };

  const openCancelPreview = async (pnrNumber: string) => {
    try {
      const res = await fetch(
        `/api/v1/bookings/cancel?pnr=${encodeURIComponent(pnrNumber)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Unable to preview refund");
      setCancelPreview({
        booking: json.booking,
        refundAmount: json.preview.refundAmount,
        deductionAmount: json.preview.deductionAmount,
        policyNote: json.preview.policyNote,
      });
    } catch (err) {
      pushToast({
        tone: "danger",
        title: "Refund preview failed",
        description: err instanceof Error ? err.message : "Try again",
      });
    }
  };

  const confirmCancel = async () => {
    if (!cancelPreview) return;
    setCancelling(true);
    try {
      const res = await fetch("/api/v1/bookings/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pnrNumber: cancelPreview.booking.pnrNumber }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Cancellation failed");

      pushToast({
        tone: "success",
        title: `Cancelled PNR ${cancelPreview.booking.pnrNumber}`,
        description: `Refund ₹${json.booking.refundAmount.toFixed(
          2
        )} calculated. Seats released & broadcast immediately.`,
      });

      if (pnrResult?.pnrNumber === json.booking.pnrNumber) {
        setPnrResult(json.booking);
      }
      setCancelPreview(null);
      await loadHistory();
    } catch (err) {
      pushToast({
        tone: "danger",
        title: "Cancellation failed",
        description: err instanceof Error ? err.message : "Try again",
      });
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          PNR Tracker &amp; Booking History
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Track live reservation status by 10-digit PNR, download e-tickets, or
          cancel tickets with instant seat release.
        </p>
      </div>

      {/* PNR Lookup Card */}
      <section className="rounded-2xl border border-slate-800 bg-[#10151e] p-5">
        <h2 className="text-sm font-semibold text-white">
          Check PNR Status (FR-10)
        </h2>
        <form
          onSubmit={handlePnrLookup}
          className="mt-3 flex flex-col gap-3 sm:flex-row"
        >
          <input
            type="text"
            maxLength={10}
            value={pnrInput}
            onChange={(e) => setPnrInput(e.target.value)}
            placeholder="Enter 10-digit PNR (e.g. 8472910345)"
            className="font-mono-tabular flex-1 rounded-xl border border-slate-700 bg-[#090c11] px-4 py-2.5 text-sm tracking-wider text-white focus:border-sky-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={pnrLoading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
          >
            {pnrLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            Track PNR
          </button>
        </form>

        {pnrError && (
          <p className="mt-3 text-xs font-medium text-rose-400">{pnrError}</p>
        )}

        {pnrResult && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0b0f16] p-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono-tabular text-base font-bold text-sky-400">
                  PNR {pnrResult.pnrNumber}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    pnrResult.status === "CAN"
                      ? "bg-rose-500/15 text-rose-300"
                      : "bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  {pnrResult.status === "CAN" ? "CANCELLED" : "CONFIRMED"}
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold text-white">
                {pnrResult.trainNumber} · {pnrResult.trainName} ({pnrResult.classType})
              </p>
              <p className="text-xs text-slate-400">
                {pnrResult.sourceCode} → {pnrResult.destCode} ·{" "}
                {pnrResult.journeyDate} · {pnrResult.passengers.length} passenger(s)
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedTicket(pnrResult)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                <Eye className="h-3.5 w-3.5" />
                View e-Ticket
              </button>
              {user &&
                pnrResult.status !== "CAN" &&
                (user.userId === pnrResult.userId ||
                  user.role === "ROLE_ADMIN") && (
                  <button
                    type="button"
                    onClick={() => openCancelPreview(pnrResult.pnrNumber)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancel Ticket
                  </button>
                )}
            </div>
          </div>
        )}
      </section>

      {/* Authenticated Booking History */}
      <section className="rounded-2xl border border-slate-800 bg-[#10151e] p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">
            Your Reservations (FR-11)
          </h2>
          {user && (
            <button
              type="button"
              onClick={loadHistory}
              className="text-xs font-medium text-sky-400 hover:text-sky-300"
            >
              Refresh
            </button>
          )}
        </div>

        {!user ? (
          <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#0b0f16] p-8 text-center">
            <Ticket className="h-8 w-8 text-slate-500" />
            <p className="mt-2 text-sm font-medium text-slate-200">
              Sign in to view and manage your ticket history
            </p>
            <Link
              href="/login"
              className="mt-3 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              Sign In
            </Link>
          </div>
        ) : historyLoading ? (
          <div className="flex h-36 items-center justify-center text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
          </div>
        ) : history.length === 0 ? (
          <div className="mt-4 rounded-xl border border-slate-800 bg-[#0b0f16] p-8 text-center text-xs text-slate-400">
            No bookings found on your account yet. Search trains on the home page
            to book a ticket.
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {history.map((b) => (
              <div
                key={b.bookingId}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#0b0f16] p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular text-sm font-bold text-sky-400">
                      PNR {b.pnrNumber}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        b.status === "CAN"
                          ? "bg-rose-500/15 text-rose-300"
                          : "bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      {b.status === "CAN" ? (
                        <XCircle className="h-3 w-3" />
                      ) : (
                        <CheckCircle2 className="h-3 w-3" />
                      )}
                      {b.status === "CAN" ? "CANCELLED" : "CONFIRMED"}
                    </span>
                    <span className="font-mono-tabular rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                      {b.classType}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-white">
                    {b.trainNumber} · {b.trainName}
                  </p>
                  <p className="text-xs text-slate-400">
                    {b.sourceCode} → {b.destCode} · {b.journeyDate} ·{" "}
                    {b.passengers.map((p) => `${p.name} (${p.allocatedSeat})`).join(", ")}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="mr-2 text-right">
                    <p className="font-mono-tabular text-sm font-bold text-white">
                      ₹{b.farePaid.toFixed(2)}
                    </p>
                    {b.status === "CAN" && (
                      <p className="font-mono-tabular text-[11px] text-emerald-400">
                        Refund: ₹{b.refundAmount.toFixed(2)}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedTicket(b)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    e-Ticket
                  </button>
                  {b.status !== "CAN" && (
                    <button
                      type="button"
                      onClick={() => openCancelPreview(b.pnrNumber)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Refund Preview & Cancel Confirmation Modal (SRS 3.1.1 & FR-09) */}
      {cancelPreview && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#10151e] p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <h3 className="text-base font-bold text-white">
                  Confirm Ticket Cancellation
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  PNR {cancelPreview.booking.pnrNumber} ·{" "}
                  {cancelPreview.booking.trainNumber}{" "}
                  {cancelPreview.booking.trainName}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2 rounded-xl border border-slate-800 bg-[#0b0f16] p-4 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>Original Fare Paid</span>
                <span className="font-mono-tabular text-slate-200">
                  ₹{cancelPreview.booking.farePaid.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Cancellation Fee</span>
                <span className="font-mono-tabular text-rose-300">
                  -₹{cancelPreview.deductionAmount.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-800 pt-2 text-sm font-bold text-emerald-400">
                <span>Refund Amount</span>
                <span className="font-mono-tabular">
                  ₹{cancelPreview.refundAmount.toFixed(2)}
                </span>
              </div>
              <p className="pt-1 text-[11px] text-slate-400">
                {cancelPreview.policyNote}
              </p>
            </div>

            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setCancelPreview(null)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Keep Ticket
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={confirmCancel}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-60"
              >
                {cancelling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Confirm Cancellation &amp; Release Seats
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedTicket && (
        <TicketModal
          booking={selectedTicket}
          onClose={() => setSelectedTicket(null)}
        />
      )}
    </div>
  );
}
