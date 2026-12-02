"use client";

import React from "react";
import Link from "next/link";
import { CheckCircle2, Printer, ShieldCheck, X, XCircle } from "lucide-react";
import type { BookingRecord } from "@/types/railsync";

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
}

export function TicketModal({
  booking,
  onClose,
}: {
  booking: BookingRecord;
  onClose: () => void;
}) {
  const isCancelled = booking.status === "CAN";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Electronic Reservation Slip"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="print-ticket relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-[#10151e] p-6 shadow-2xl">
        <div className="no-print mb-5 flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            {isCancelled ? (
              <XCircle className="h-5 w-5 text-rose-400" />
            ) : (
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
            )}
            <div>
              <h2 className="text-base font-semibold text-white">
                {isCancelled ? "Cancelled Ticket Receipt" : "Confirmed e-Ticket"}
              </h2>
              <p className="text-xs text-slate-400">
                Issued atomically via PostgreSQL ACID transaction
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ticket modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* PNR Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0b0f16] p-4">
          <div>
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              PNR Number
            </span>
            <p className="font-mono-tabular mt-0.5 text-2xl font-bold tracking-widest text-sky-400">
              {booking.pnrNumber}
            </p>
          </div>
          <div className="text-right">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                isCancelled
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                  : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {isCancelled ? "CANCELLED (CAN)" : "CONFIRMED (CNF)"}
            </span>
            <p className="font-mono-tabular mt-1 text-xs text-slate-400">
              Class: {booking.classType} · Journey {booking.journeyDate}
            </p>
          </div>
        </div>

        {/* Train & Route Summary */}
        <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-slate-800 bg-[#0d121b] p-4 sm:grid-cols-3">
          <div>
            <p className="font-mono-tabular text-xs font-semibold text-sky-400">
              {booking.trainNumber}
            </p>
            <p className="mt-0.5 text-sm font-semibold text-white">
              {booking.trainName}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400 uppercase">Departure</p>
            <p className="font-mono-tabular mt-0.5 text-base font-bold text-white">
              {formatTime(booking.departureTime)} · {booking.sourceCode}
            </p>
            <p className="text-xs text-slate-400">{booking.sourceName}</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400 uppercase">Arrival</p>
            <p className="font-mono-tabular mt-0.5 text-base font-bold text-white">
              {formatTime(booking.arrivalTime)} · {booking.destCode}
            </p>
            <p className="text-xs text-slate-400">{booking.destName}</p>
          </div>
        </div>

        {/* Passenger Table */}
        <div className="mt-4 overflow-hidden rounded-xl border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0b0f16] text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              <tr>
                <th className="px-4 py-2.5">#</th>
                <th className="px-4 py-2.5">Passenger Name</th>
                <th className="px-4 py-2.5">Age / Sex</th>
                <th className="px-4 py-2.5">Allocated Berth</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 bg-[#10151e]">
              {booking.passengers.map((p, idx) => (
                <tr key={p.passengerId}>
                  <td className="font-mono-tabular px-4 py-2.5 text-slate-400">
                    {idx + 1}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-100">
                    {p.name}
                  </td>
                  <td className="font-mono-tabular px-4 py-2.5 text-slate-300">
                    {p.age} / {p.gender}
                  </td>
                  <td className="font-mono-tabular px-4 py-2.5 font-semibold text-emerald-300">
                    {isCancelled ? "RELEASED" : p.allocatedSeat}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Fare Summary */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0b0f16] px-4 py-3 text-xs">
          <div>
            <span className="text-slate-400">Total Fare Paid: </span>
            <span className="font-mono-tabular font-semibold text-white">
              ₹{booking.farePaid.toFixed(2)}
            </span>
            {isCancelled && (
              <span className="ml-4 text-emerald-300">
                Refund Credited:{" "}
                <strong className="font-mono-tabular">
                  ₹{booking.refundAmount.toFixed(2)}
                </strong>
              </span>
            )}
          </div>
          <span className="font-mono-tabular text-[11px] text-slate-500">
            Simulated e-Ticket · Prototype Payment
          </span>
        </div>

        <div className="no-print mt-5 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
          >
            <Printer className="h-4 w-4" />
            Print / Save PDF
          </button>
          <Link
            href="/bookings"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
          >
            View My Bookings
          </Link>
        </div>
      </div>
    </div>
  );
}
