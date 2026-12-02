import type { AvailabilityStatus } from "@/types/railsync";

export function deriveAvailabilityStatus(
  availableSeats: number,
  racSeats: number,
  waitlistCount: number
): AvailabilityStatus {
  if (availableSeats > 0) return "AVAILABLE";
  if (racSeats > 0 && waitlistCount === 0) return "RAC";
  if (waitlistCount > 0) return "WAITLIST";
  return "SOLD OUT";
}
