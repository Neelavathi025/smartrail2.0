export type PageRoute =
  | 'home'
  | 'explore'
  | 'live-tracking'
  | 'journey-rescue'
  | 'about'
  | 'auth'
  | 'passenger-dashboard'
  | 'admin'
  | 'admin-dashboard';

export type PassengerSection =
  | 'overview'
  | 'live'
  | 'search'
  | 'bookings'
  | 'pnr';

export type AdminSection =
  | 'overview'
  | 'trains'
  | 'stations'
  | 'schedules'
  | 'coaches'
  | 'passengers'
  | 'bookings'
  | 'audit';

export type UserRole = 'passenger' | 'admin';

export type TravelClass = 'SL' | '3A' | '2A' | '1A' | 'CC' | 'EC' | '2S';

export type AvailabilityCategory = 'AVL' | 'RAC' | 'WL';

export type TrainType =
  | 'Vande Bharat'
  | 'Rajdhani / Shatabdi'
  | 'Superfast Express'
  | 'Mail / Express';

export type TrainStatus = 'On Schedule' | 'Delayed' | 'Maintenance';

export type BookingStatus = 'Confirmed' | 'RAC' | 'Waitlisted' | 'Completed' | 'Cancelled';

export interface Station {
  id: string;
  code: string;
  name: string;
  city: string;
  state?: string;
  region: string;
  platforms: number;
  dailyDepartures: number;
  status: 'Operational' | 'Upgrading';
}

export interface TrainClassOption {
  classType: TravelClass;
  fare: number;
  availableSeats: number;
  capacity?: number;
  availabilityCategory: AvailabilityCategory;
  availabilityLabel: string;
  coachPrefix: string;
}

export interface Train {
  id: string;
  active?: boolean;
  number: string;
  name: string;
  type: TrainType;
  originCode: string;
  destinationCode: string;
  departureTime: string; // 24h IST HH:MM
  arrivalTime: string; // 24h IST HH:MM
  durationMinutes: number;
  stops: number;
  distanceKm: number;
  daysOfOperation: string;
  status: TrainStatus;
  onTimePercent: number;
  amenities: string[];
  classes: TrainClassOption[];
}

export interface ConnectingInterchange {
  stationCode: string;
  arrivalTime: string;
  departureTime: string;
  waitMinutes: number;
}

export interface ConnectingJourney {
  id: string;
  legs: Train[];
  interchanges: ConnectingInterchange[];
  stopsCount: number; // 1 or 2 interchanges
  totalDurationMinutes: number;
  totalDistanceKm: number;
  minTotalFare: number;
  boardingValidated: boolean;
}

export interface BookingLeg {
  trainId: string;
  trainNumber: string;
  trainName: string;
  originCode: string;
  destinationCode: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  distanceKm: number;
  classType: TravelClass;
  coach: string;
  seats: string;
  platform: string;
  farePerPassenger: number;
  subtotalFare: number;
}

export interface FareBreakdown {
  baseFare: number;
  reservationCharge: number;
  tatkalCharge: number;
  simulatedGst: number;
  totalFare: number;
}

export interface CancellationRecord {
  cancelledAt: string; // ISO string
  reason: string;
  cancellationCharge: number;
  estimatedRefund: number;
  refundRuleApplied: string;
  refundStatus: 'Simulated — Not Processed';
  cancelledBy: string;
}

export interface CancellationEstimate {
  bookingId: string;
  pnr: string;
  eligible: boolean;
  reasonIfIneligible?: string;
  totalFare: number;
  cancellationCharge: number;
  estimatedRefund: number;
  refundRuleApplied: string;
  hoursUntilDeparture: number;
  disclaimer: string;
}

export interface PassengerBooking {
  id: string;
  pnr: string; // 10-digit Indian Railway PNR
  userId: string;
  passengerName: string;
  passengerEmail: string;
  trainId: string;
  trainNumber: string;
  trainName: string;
  originCode: string;
  boardingStationCode?: string;
  destinationCode: string;
  journeyDate: string; // ISO YYYY-MM-DD (rendered as DD-MM-YYYY)
  departureTime: string; // IST HH:MM
  arrivalTime: string; // IST HH:MM
  classType: TravelClass;
  passengers: number;
  coach: string;
  seats: string;
  quota: 'GN' | 'TQ' | 'LD' | 'SS';
  totalFare: number;
  status: BookingStatus;
  bookedAt: string;
  platform: string;
  journeyType?: 'direct' | 'connecting';
  legs?: BookingLeg[];
  interchanges?: ConnectingInterchange[];
  passengerDetails?: AgentPassengerDetail[];
  fareBreakdown?: FareBreakdown;
  qrReference?: string;
  cancellation?: CancellationRecord;
}

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  memberSince: string;
  phone?: string;
  preferredClass?: TravelClass;
}

export interface SearchQuery {
  from: string;
  to: string;
  date: string;
  passengers: number;
  travelClass?: TravelClass | 'All';
}

export interface AgentPassengerDetail {
  name: string;
  age: number;
  gender: 'Male' | 'Female' | 'Other';
  berthPreference?: string;
}

export interface AgentRouteLegSummary {
  trainNumber: string;
  trainName: string;
  trainType: string;
  originCode: string;
  destinationCode: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  distanceKm: number;
  classType: TravelClass;
  farePerPassenger: number;
  availabilityLabel: string;
  availabilityCategory: AvailabilityCategory;
  coachPrefix: string;
}

export interface AgentRouteOption {
  id: string;
  kind: 'direct' | 'connecting';
  label: string;
  tags: string[]; // e.g. 'Cheapest', 'Fastest', 'Fewest Changes', 'Best Transfer'
  reason: string;
  totalDurationMinutes: number;
  totalFarePerPassenger: number;
  stopsCount: number;
  legs: AgentRouteLegSummary[];
  interchanges: ConnectingInterchange[];
}

export interface AgentPendingBooking {
  confirmationToken: string;
  journeyDate: string; // YYYY-MM-DD
  passengersCount: number;
  quota: 'GN' | 'TQ' | 'LD' | 'SS';
  passengerDetails: AgentPassengerDetail[];
  legs: AgentRouteLegSummary[];
  baseFareTotal: number;
  reservationFee: number;
  totalFare: number;
  expiresAt: string;
  notes: string[];
}

export interface ChatAction {
  label: string;
  route?: PageRoute;
  passengerSection?: PassengerSection;
  search?: Partial<SearchQuery>;
  pnr?: string;
  prompt?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  actions?: ChatAction[];
  toolsUsed?: string[];
  routeOptions?: AgentRouteOption[];
  pendingBooking?: AgentPendingBooking;
  confirmedTickets?: PassengerBooking[];
  bookingsList?: PassengerBooking[];
  errorCode?: string;
}

export interface AdminStats {
  totalTrains: number;
  activeTrains: number;
  totalStations: number;
  totalBookings: number;
  confirmedBookings: number;
  registeredPassengers: number;
  totalRevenue: number;
  averageOccupancy: number;
}

export type JourneyStatus =
  | 'Scheduled'
  | 'Boarding'
  | 'Departed'
  | 'In Transit'
  | 'Approaching Station'
  | 'Arrived'
  | 'Delayed'
  | 'Cancelled';

export type DemoJourneyStage =
  | 'default'
  | 'scheduled'
  | 'boarding'
  | 'departed'
  | 'in_transit_55'
  | 'approaching_28'
  | 'final_approach_8'
  | 'arrived'
  | 'delayed_18';

export type SmartAlertThreshold = '60' | '30' | '10' | 'arrived';

export interface TrackingStopItem {
  code: string;
  name: string;
  city: string;
  distanceFromOriginKm: number;
  platform: string;
  scheduledArrival: string; // IST HH:MM or 'Origin'
  scheduledDeparture: string; // IST HH:MM or 'Terminus'
  estimatedArrival: string;
  estimatedDeparture: string;
  haltMinutes: number;
  state: 'completed' | 'current' | 'upcoming' | 'destination';
}

export interface LegTrackingInfo {
  legIndex: number;
  trainNumber: string;
  trainName: string;
  corridorName: string;
  originCode: string;
  destinationCode: string;
  departureTime: string;
  scheduledArrivalTime: string;
  estimatedArrivalTime: string;
  durationMinutes: number;
  distanceKm: number;
  classType: TravelClass;
  coach: string;
  seats: string;
  platform: string;
  trackingAvailable: boolean;
  unavailableReason?: string;
  status: JourneyStatus;
  delayMinutes: number;
  progressPercent: number;
  remainingMinutes: number;
  remainingDistanceKm: number;
  currentOrLastStationCode: string | null;
  currentOrLastStationName: string | null;
  nextStationCode: string | null;
  nextStationName: string | null;
  statusSummary: string;
  stops: TrackingStopItem[];
  interchangeAfter?: ConnectingInterchange;
}

export interface PersistedAlertPreferences {
  bookingId: string;
  enabled: boolean;
  alerts: Record<SmartAlertThreshold, boolean>;
  browserNotificationsEnabled: boolean;
  updatedAt: string;
}

export interface PersistedSmartAlert {
  id: string;
  dedupeKey: string;
  bookingId: string;
  userId: string;
  pnr: string;
  trainNumber: string;
  threshold: SmartAlertThreshold;
  title: string;
  message: string;
  triggeredAt: string;
  acknowledged: boolean;
}

export interface BookingTrackingSummary {
  bookingId: string;
  pnr: string;
  trainNumber: string;
  trainName: string;
  originCode: string;
  boardingStationCode: string;
  destinationCode: string;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  bookingStatus: BookingStatus;
  journeyType: 'direct' | 'connecting';
  legsCount: number;
  journeyStatus: JourneyStatus;
  trackingAvailable: boolean;
}

export interface BookingTrackingRecord {
  booking: PassengerBooking;
  journeyStatus: JourneyStatus;
  dataSource: 'demonstration';
  dataSourceLabel: string;
  liveProviderConnected: boolean;
  disclaimer: string;
  trackingAvailable: boolean;
  unavailableReason?: string;
  activeStage: DemoJourneyStage;
  lastUpdatedAt: string;
  overallProgressPercent: number;
  overallRemainingMinutes: number;
  overallRemainingDistanceKm: number;
  delayMinutes: number;
  legs: LegTrackingInfo[];
  alertPreferences: PersistedAlertPreferences;
  alerts: PersistedSmartAlert[];
}

export interface ManagedRouteStop {
  stationCode: string;
  arrivalTime: string; // HH:MM IST or 'Origin'
  departureTime: string; // HH:MM IST or 'Terminus'
  haltMinutes: number;
  distanceKm: number;
  platform: string;
}

export interface ManagedTrainSchedule {
  trainNumber: string;
  trainName: string;
  operatingDays: string;
  stops: ManagedRouteStop[];
  updatedAt: string;
}

export interface AdminAuditLogEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: 'train' | 'station' | 'schedule' | 'coach' | 'booking';
  entityId: string;
  summary: string;
}

export interface AdminOverviewData {
  totalPassengers: number;
  totalTrains: number;
  activeTrains: number;
  totalStations: number;
  totalBookings: number;
  confirmedBookings: number;
  waitlistedBookings: number;
  completedBookings: number;
  cancelledBookings: number;
  activeRevenue: number;
  trainStatusBreakdown: { label: string; count: number }[];
  trainTypeBreakdown: { label: string; count: number }[];
  bookingStatusBreakdown: { label: string; count: number }[];
  recentBookings: PassengerBooking[];
  recentAuditLogs: AdminAuditLogEntry[];
}

export interface AdminPassengerSummary {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  memberSince: string;
  phone?: string;
  preferredClass?: TravelClass;
  bookingsCount: number;
  activeBookingsCount: number;
}

export interface AdminCancellationRecord extends CancellationRecord {
  id: string;
  bookingId: string;
  pnr: string;
  userId: string;
  trainNumber: string;
  trainName: string;
  journeyDate: string;
  totalFare: number;
}

/* -------------------------------------------------------------------------- */
/*  Step 12A: Journey Rescue Engine                                           */
/* -------------------------------------------------------------------------- */

export type ConnectionRiskLevel = 'Safe' | 'At Risk' | 'Critical' | 'Missed' | 'Unknown';

export type DataReliabilityStatus =
  | 'verified'
  | 'demonstration'
  | 'stale'
  | 'unavailable'
  | 'invalid';

export type DelayProviderKind = 'external_verified' | 'demonstration' | 'unavailable';

export type RescueScenarioId =
  | 'booking_default'
  | 'on_time'
  | 'delay_15'
  | 'delay_40'
  | 'insufficient_transfer'
  | 'missed'
  | 'stale_or_missing';

export interface StationTransferRequirement {
  stationCode: string;
  stationName: string;
  minTransferMinutes: number;
  platformGuidance: string;
  isDefault: boolean;
}

export interface TrainRunningUpdate {
  trainNumber: string;
  delayMinutes: number | null;
  expectedArrivalTime?: string | null;
  source: string;
  providerKind: DelayProviderKind;
  verified: boolean;
  observedAt: string | null;
  lastUpdatedAt: string | null;
  reliability: DataReliabilityStatus;
  staleReason?: string;
}

export interface JourneyLegTiming {
  legIndex: number;
  trainNumber: string;
  trainName: string;
  originCode: string;
  originName: string;
  destinationCode: string;
  destinationName: string;
  departureDate: string;
  arrivalDate: string;
  scheduledDepartureTime: string;
  scheduledArrivalTime: string;
  expectedArrivalTime: string | null;
  expectedArrivalDate: string | null;
  delayMinutes: number | null;
  durationMinutes: number;
  distanceKm: number;
  classType: TravelClass;
  coach: string;
  seats: string;
  platform: string;
  overnight: boolean;
  update: TrainRunningUpdate;
  scheduleValid: boolean;
  scheduleError?: string;
}

export interface InterchangeConnectionAnalysis {
  index: number;
  stationCode: string;
  stationName: string;
  incomingTrainNumber: string;
  incomingTrainName: string;
  outgoingTrainNumber: string;
  outgoingTrainName: string;
  scheduledIncomingArrival: string;
  scheduledIncomingArrivalDate: string;
  expectedIncomingArrival: string | null;
  expectedIncomingArrivalDate: string | null;
  outgoingDeparture: string;
  outgoingDepartureDate: string;
  scheduledInterchangeMinutes: number | null;
  availableInterchangeMinutes: number | null;
  requiredTransferMinutes: number;
  connectionBufferMinutes: number | null;
  riskLevel: ConnectionRiskLevel;
  reason: string;
  guidance: string;
  overnightTransfer: boolean;
  delayMinutes: number | null;
  dataSource: string;
  providerKind: DelayProviderKind;
  lastUpdatedAt: string | null;
  reliability: DataReliabilityStatus;
  scheduleValid: boolean;
  scheduleError?: string;
}

export interface JourneyRescueBookingSummary {
  bookingId: string;
  pnr: string;
  journeyType: 'direct' | 'connecting';
  legsCount: number;
  trainNumber: string;
  trainName: string;
  originCode: string;
  destinationCode: string;
  journeyDate: string;
  departureTime: string;
  arrivalTime: string;
  bookingStatus: BookingStatus;
  overallRisk: ConnectionRiskLevel;
  minBufferMinutes: number | null;
  interchangeCodes: string[];
}

export interface JourneyRescueEvaluation {
  bookingId: string;
  pnr: string;
  passengerName: string;
  bookingStatus: BookingStatus;
  journeyType: 'direct' | 'connecting';
  originCode: string;
  destinationCode: string;
  journeyDate: string;
  timezone: 'IST (UTC+05:30)';
  mode: 'verified_live' | 'demonstration' | 'unavailable';
  modeLabel: string;
  liveProviderConfigured: boolean;
  disclaimer: string;
  passengerProtectionNotice: string;
  scenarioId: RescueScenarioId;
  overallRisk: ConnectionRiskLevel;
  overallSummary: string;
  evaluatedAt: string;
  lastInformationUpdate: string | null;
  sourceLabel: string;
  legs: JourneyLegTiming[];
  connections: InterchangeConnectionAnalysis[];
  stationTransferRules: StationTransferRequirement[];
}

