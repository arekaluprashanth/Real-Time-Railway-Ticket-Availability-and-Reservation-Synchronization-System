"use client";

import React from "react";
import type { AvailabilityStatus } from "@/types/railsync";

export function AvailabilityBadge({
  status,
  availableSeats,
  racSeats,
  waitlistCount,
}: {
  status: AvailabilityStatus;
  availableSeats: number;
  racSeats?: number;
  waitlistCount?: number;
}) {
  if (status === "AVAILABLE") {
    const low = availableSeats <= 2;
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide ${
          low
            ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
            : "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
        }`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            low ? "bg-amber-400" : "bg-emerald-400"
          }`}
        />
        AVAILABLE · {availableSeats}
      </span>
    );
  }

  if (status === "RAC") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-amber-300">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
        RAC · {racSeats ?? 1}
      </span>
    );
  }

  if (status === "WAITLIST") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-orange-500/40 bg-orange-500/15 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-orange-300">
        <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
        WAITLIST · WL{waitlistCount ?? 1}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-rose-300">
      <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
      SOLD OUT
    </span>
  );
}
