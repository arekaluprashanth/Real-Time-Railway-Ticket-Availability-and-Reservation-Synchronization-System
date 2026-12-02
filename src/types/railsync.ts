export type UserRole = "ROLE_PASSENGER" | "ROLE_ADMIN" | "ROLE_AUDITOR";

export type CoachClass = "1A" | "2A" | "3A" | "SL";

export type AvailabilityStatus = "AVAILABLE" | "RAC" | "WAITLIST" | "SOLD OUT";

export type BookingStatus = "CNF" | "RAC" | "WL" | "CAN";

export type BerthPreference = "LB" | "MB" | "UB" | "SL" | "SU" | "NONE";

export type Gender = "M" | "F" | "OTHER";

export interface AuthUser {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string | null;
  isActive: boolean;
  createdAt?: string;
}

export interface Station {
  stationId: number;
  code: string;
  name: string;
  city: string;
  state: string;
}

export interface RouteStop {
  stopOrder: number;
  stationId: number;
  stationCode: string;
  stationName: string;
  city: string;
  arrivalOffsetMin: number;
  departureOffsetMin: number;
  distanceKm: number;
  haltMin: number;
}

export interface InventoryItem {
  inventoryId: string;
  scheduleId: string;
  classType: CoachClass;
  totalSeats: number;
  availableSeats: number;
  racSeats: number;
  waitlistCount: number;
  baseFare: number;
  version: number;
  status: AvailabilityStatus;
}

export interface TrainSearchResult {
  scheduleId: string;
  trainId: string;
  trainNumber: string;
  trainName: string;
  trainType: string;
  sourceCode: string;
  sourceName: string;
  destCode: string;
  destName: string;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  distanceKm: number;
  isCancelled: boolean;
  inventory: InventoryItem[];
  routeStops: RouteStop[];
}

export interface PassengerInput {
  name: string;
  age: number;
  gender: Gender;
  berthPreference: BerthPreference;
}

export interface PassengerRecord extends PassengerInput {
  passengerId: string;
  bookingId: string;
  allocatedSeat: string;
}

export interface BookingRecord {
  bookingId: string;
  pnrNumber: string;
  userId: string;
  scheduleId: string;
  trainNumber: string;
  trainName: string;
  sourceCode: string;
  sourceName: string;
  destCode: string;
  destName: string;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  classType: CoachClass;
  farePaid: number;
  refundAmount: number;
  status: BookingStatus;
  createdAt: string;
  cancelledAt: string | null;
  passengers: PassengerRecord[];
}

export interface SyncEvent {
  eventId: number;
  eventType:
    | "INVENTORY_SYNC"
    | "INVENTORY_RESTORED"
    | "SOLD_OUT"
    | "QUOTA_UPDATED"
    | "SCHEDULE_CANCELLED";
  scheduleId: string;
  trainId: string;
  trainNumber: string;
  classType: CoachClass | "ALL";
  availableSeats: number;
  totalSeats: number;
  delta: number;
  message: string;
  createdAt: string;
}

export interface AlternativeRecommendation {
  scheduleId: string;
  trainId: string;
  trainNumber: string;
  trainName: string;
  departureTime: string;
  arrivalTime: string;
  classType: CoachClass;
  availableSeats: number;
  totalSeats: number;
  baseFare: number;
  utilityScore: number;
  departureGapMinutes: number;
  fareDifference: number;
  reason: string;
}

export interface DemandPoint {
  dayOffset: number;
  date: string;
  predictedBookings: number;
  lowerBound: number;
  upperBound: number;
}

export interface ClassPrediction {
  classType: CoachClass;
  availableSeats: number;
  totalSeats: number;
  sellOutProbability: number;
  riskLevel: "LOW" | "MODERATE" | "HIGH" | "CRITICAL";
  waitlistConfirmationProb: number | null;
  factors: {
    seatsLeft: number;
    bookingVelocityPerHour: number;
    daysToDeparture: number;
    isWeekend: boolean;
  };
}

export interface AIPredictionResponse {
  trainId: string;
  trainNumber: string;
  trainName: string;
  journeyDate: string;
  advisoryNotice: string;
  isColdStart: boolean;
  modelVersion: string;
  inferenceMs: number;
  demandScore: number;
  sellOutProb: number;
  demandForecast: DemandPoint[];
  classPredictions: ClassPrediction[];
  alternatives: AlternativeRecommendation[];
}
