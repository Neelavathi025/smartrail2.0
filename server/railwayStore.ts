import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Request } from 'express';
import {
  ALL_TRAVEL_CLASSES,
  INITIAL_BOOKINGS,
  INITIAL_STATIONS,
  INITIAL_TRAINS,
  INITIAL_USERS,
  formatDateDMY,
  formatDuration,
  getRelativeDate,
} from '../src/data/seedData.ts';
import { getRouteSequenceForTrain } from '../src/data/routeSequences.ts';
import { addMinutesToTimeString, computeTrackingSnapshot, LiveTrackingSnapshot } from '../src/services/trackingEngine.ts';
import type {
  AdminAuditLogEntry,
  AdminOverviewData,
  AdminPassengerSummary,
  AgentPassengerDetail,
  AgentPendingBooking,
  AgentRouteLegSummary,
  AgentRouteOption,
  BookingLeg,
  BookingStatus,
  CancellationEstimate,
  CancellationRecord,
  ConnectingInterchange,
  FareBreakdown,
  ManagedRouteStop,
  ManagedTrainSchedule,
  PassengerBooking,
  Station,
  Train,
  TrainClassOption,
  TrainStatus,
  TrainType,
  TravelClass,
  UserProfile,
  UserRole,
} from '../src/types/railway.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_DIR = path.resolve(__dirname, 'data');
const DB_FILE = path.resolve(DB_DIR, 'smartrail-db.json');

// Ephemeral HMAC key if SESSION_SECRET is not provided in environment
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const CONFIRMATION_TTL_MS = 15 * 60 * 1000;

export interface VerifiedSessionUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
}

interface SessionPayload extends VerifiedSessionUser {
  exp: number;
}

export function issueSessionToken(user: {
  id: string;
  email: string;
  fullName: string;
  role?: UserRole;
}): string {
  const payload: SessionPayload = {
    id: String(user.id).slice(0, 80),
    email: String(user.email).trim().toLowerCase().slice(0, 120),
    fullName: String(user.fullName).trim().slice(0, 100),
    role: user.role === 'admin' ? 'admin' : 'passenger',
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(req: Request): VerifiedSessionUser | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  const dotIndex = token.indexOf('.');
  if (dotIndex <= 0) return null;

  const encoded = token.slice(0, dotIndex);
  const sig = token.slice(dotIndex + 1);
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.id || !payload.email || typeof payload.exp !== 'number' || payload.exp < Date.now()) {
      return null;
    }
    return {
      id: payload.id,
      email: payload.email,
      fullName: payload.fullName,
      role: payload.role === 'admin' ? 'admin' : 'passenger',
    };
  } catch {
    return null;
  }
}

interface PersistedCancellationEntry extends CancellationRecord {
  id: string;
  bookingId: string;
  pnr: string;
  userId: string;
  trainNumber: string;
  trainName: string;
  journeyDate: string;
  totalFare: number;
}

interface PersistedDatabase {
  version: number;
  updatedAt: string;
  bookings: PassengerBooking[];
  cancellations: PersistedCancellationEntry[];
  stations?: Station[];
  trains?: Train[];
  users?: UserProfile[];
  schedules?: ManagedTrainSchedule[];
  auditLogs?: AdminAuditLogEntry[];
}

export function generateQrReference(booking: {
  pnr: string;
  userId: string;
  journeyDate: string;
  totalFare: number;
}): string {
  const payload = `${booking.pnr}|${booking.userId}|${booking.journeyDate}|${booking.totalFare}`;
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('hex')
    .slice(0, 12)
    .toUpperCase();
  return `SMARTRAIL2|PNR:${booking.pnr}|DATE:${booking.journeyDate}|REF:SR-${sig}|DEMO`;
}

function hydrateBooking(b: PassengerBooking): PassengerBooking {
  const boardingStationCode = b.boardingStationCode || b.originCode;
  const journeyType = b.journeyType || (b.legs && b.legs.length > 1 ? 'connecting' : 'direct');
  const fareBreakdown = b.fareBreakdown || buildFareBreakdown(b.totalFare, b.passengers, b.quota, b.classType);
  const qrReference = b.qrReference || generateQrReference(b);
  return {
    ...b,
    boardingStationCode,
    journeyType,
    fareBreakdown,
    qrReference,
  };
}

function buildFareBreakdown(
  totalFare: number,
  passengersCount: number,
  quota: 'GN' | 'TQ' | 'LD' | 'SS',
  classType: TravelClass
): FareBreakdown {
  const isAc = classType !== 'SL' && classType !== '2S';
  const reservationPerPax =
    classType === '1A' ? 60 : classType === '2A' ? 50 : isAc ? 40 : 20;
  const reservationCharge = Math.min(totalFare, reservationPerPax * Math.max(1, passengersCount));
  const tatkalCharge = quota === 'TQ' ? Math.min(Math.max(0, totalFare - reservationCharge), 100 * Math.max(1, passengersCount)) : 0;
  const simulatedGst = isAc ? Math.round(totalFare * 0.0476) : 0;
  const baseFare = Math.max(0, totalFare - reservationCharge - tatkalCharge - simulatedGst);
  return {
    baseFare,
    reservationCharge,
    tatkalCharge,
    simulatedGst,
    totalFare,
  };
}

function buildSeededSchedules(trains: Train[]): ManagedTrainSchedule[] {
  const now = new Date().toISOString();
  return trains.map((train) => {
    const seq = getRouteSequenceForTrain(train.number);
    if (seq && seq.stops.length >= 2) {
      const stops: ManagedRouteStop[] = seq.stops.map((st, idx) => {
        const isFirst = idx === 0;
        const isLast = idx === seq.stops.length - 1;
        const halt = isFirst || isLast ? 0 : idx === seq.stops.length - 2 ? 3 : 5;
        return {
          stationCode: st.code,
          arrivalTime: isFirst
            ? 'Origin'
            : addMinutesToTimeString(train.departureTime, st.minutesFromOrigin),
          departureTime: isLast
            ? 'Terminus'
            : addMinutesToTimeString(train.departureTime, st.minutesFromOrigin + halt),
          haltMinutes: halt,
          distanceKm: st.distanceFromOriginKm,
          platform: st.platform,
        };
      });
      return {
        trainNumber: train.number,
        trainName: train.name,
        operatingDays: train.daysOfOperation,
        stops,
        updatedAt: now,
      };
    }
    return {
      trainNumber: train.number,
      trainName: train.name,
      operatingDays: train.daysOfOperation,
      stops: [
        {
          stationCode: train.originCode,
          arrivalTime: 'Origin',
          departureTime: train.departureTime,
          haltMinutes: 0,
          distanceKm: 0,
          platform: 'Platform 1',
        },
        {
          stationCode: train.destinationCode,
          arrivalTime: train.arrivalTime,
          departureTime: 'Terminus',
          haltMinutes: 0,
          distanceKm: train.distanceKm,
          platform: 'Platform 2',
        },
      ],
      updatedAt: now,
    };
  });
}

function hydrateTrain(t: Train): Train {
  return {
    ...t,
    active: t.active !== false,
    classes: t.classes.map((c) => ({
      ...c,
      capacity:
        typeof c.capacity === 'number' && c.capacity >= c.availableSeats
          ? c.capacity
          : Math.max(c.availableSeats, c.classType === 'SL' ? 72 : c.classType === '3A' ? 64 : c.classType === '2A' ? 46 : c.classType === '1A' ? 24 : c.classType === 'CC' ? 78 : c.classType === 'EC' ? 52 : 108),
    })),
  };
}

function loadDatabase(): {
  bookings: PassengerBooking[];
  cancellations: PersistedCancellationEntry[];
  stations: Station[];
  trains: Train[];
  users: UserProfile[];
  schedules: ManagedTrainSchedule[];
  auditLogs: AdminAuditLogEntry[];
} {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
      const trains =
        Array.isArray(parsed.trains) && parsed.trains.length > 0
          ? parsed.trains.map(hydrateTrain)
          : INITIAL_TRAINS.map(hydrateTrain);
      const stations =
        Array.isArray(parsed.stations) && parsed.stations.length > 0
          ? parsed.stations.map((s) => ({ ...s }))
          : INITIAL_STATIONS.map((s) => ({ ...s }));
      const users =
        Array.isArray(parsed.users) && parsed.users.length > 0
          ? parsed.users.map((u) => ({ ...u }))
          : INITIAL_USERS.map((u) => ({ ...u }));
      const schedules =
        Array.isArray(parsed.schedules) && parsed.schedules.length > 0
          ? parsed.schedules
          : buildSeededSchedules(trains);
      const auditLogs = Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [];
      if (Array.isArray(parsed.bookings) && parsed.bookings.length > 0) {
        const bookings = parsed.bookings.map(hydrateBooking);
        const cancellations = Array.isArray(parsed.cancellations) ? parsed.cancellations : [];
        return { bookings, cancellations, stations, trains, users, schedules, auditLogs };
      }
    }
  } catch (err) {
    console.warn('Could not load persisted SmartRail DB, seeding initial data:', err);
  }
  const seededBookings = INITIAL_BOOKINGS.map(hydrateBooking);
  const seededCancellations: PersistedCancellationEntry[] = seededBookings
    .filter((b) => b.cancellation)
    .map((b) => ({
      id: `can-${b.id}`,
      bookingId: b.id,
      pnr: b.pnr,
      userId: b.userId,
      trainNumber: b.trainNumber,
      trainName: b.trainName,
      journeyDate: b.journeyDate,
      totalFare: b.totalFare,
      ...b.cancellation!,
    }));
  const seededTrains = INITIAL_TRAINS.map(hydrateTrain);
  return {
    bookings: seededBookings,
    cancellations: seededCancellations,
    stations: INITIAL_STATIONS.map((s) => ({ ...s })),
    trains: seededTrains,
    users: INITIAL_USERS.map((u) => ({ ...u })),
    schedules: buildSeededSchedules(seededTrains),
    auditLogs: [],
  };
}

function persistDatabase(): void {
  try {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
    const payload: PersistedDatabase = {
      version: 3,
      updatedAt: new Date().toISOString(),
      bookings: bookingsStore,
      cancellations: cancellationsStore,
      stations: stationsStore,
      trains: trainsStore,
      users: usersStore,
      schedules: schedulesStore,
      auditLogs: auditLogsStore,
    };
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.warn('Failed to persist SmartRail DB:', err);
  }
}

// Persistent server store (loaded from disk on boot, saved atomically on mutations)
const initialDb = loadDatabase();
const stationsStore: Station[] = initialDb.stations;
const trainsStore: Train[] = initialDb.trains;
const bookingsStore: PassengerBooking[] = initialDb.bookings;
const cancellationsStore: PersistedCancellationEntry[] = initialDb.cancellations;
const usersStore: UserProfile[] = initialDb.users;
const schedulesStore: ManagedTrainSchedule[] = initialDb.schedules;
const auditLogsStore: AdminAuditLogEntry[] = initialDb.auditLogs;
persistDatabase();

interface PendingConfirmationRecord {
  booking: AgentPendingBooking;
  userId: string;
  userEmail: string;
  consumed: boolean;
  createdTickets?: PassengerBooking[];
  expiresAtMs: number;
}

const pendingConfirmations = new Map<string, PendingConfirmationRecord>();

// Active simulated tracking store (shared with server.ts)
export interface ActiveTrackRecord {
  bookingId?: string;
  pnr?: string;
  trainNumber: string;
  trainName: string;
  departureTime: string;
  elapsedMinutes: number;
  delayMinutes: number;
  updatedAt: string;
}

export const trackingRegistry = new Map<string, ActiveTrackRecord>([
  [
    '12028',
    {
      bookingId: 'bk-001',
      pnr: '4528193047',
      trainNumber: '12028',
      trainName: 'KSR Bengaluru–Chennai Shatabdi',
      departureTime: '06:00',
      elapsedMinutes: 135,
      delayMinutes: 0,
      updatedAt: new Date().toISOString(),
    },
  ],
  [
    '16526',
    {
      bookingId: 'bk-002',
      pnr: '8291046732',
      trainNumber: '16526',
      trainName: 'Kanyakumari Island Express',
      departureTime: '11:40',
      elapsedMinutes: 265,
      delayMinutes: 8,
      updatedAt: new Date().toISOString(),
    },
  ],
  [
    '12124',
    {
      bookingId: 'bk-004',
      pnr: '6712398450',
      trainNumber: '12124',
      trainName: 'Deccan Queen Superfast Express',
      departureTime: '07:15',
      elapsedMinutes: 74,
      delayMinutes: 0,
      updatedAt: new Date().toISOString(),
    },
  ],
  [
    '12951',
    {
      bookingId: 'bk-005',
      pnr: '3849102654',
      trainNumber: '12951',
      trainName: 'Mumbai–New Delhi Rajdhani Express',
      departureTime: '17:00',
      elapsedMinutes: 410,
      delayMinutes: 12,
      updatedAt: new Date().toISOString(),
    },
  ],
]);

// --- Helper utilities ---

function parseTimeToMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function computeLayoverMinutes(arrivalTime: string, nextDepartureTime: string): number {
  const arr = parseTimeToMinutes(arrivalTime) ?? 0;
  const dep = parseTimeToMinutes(nextDepartureTime) ?? 0;
  let wait = dep - arr;
  if (wait < 0) wait += 24 * 60;
  return wait;
}

const STATION_ALIASES: Record<string, string> = {
  bangalore: 'SBC',
  bengaluru: 'SBC',
  'ksr bengaluru': 'SBC',
  'bengaluru city': 'SBC',
  sbc: 'SBC',
  yesvantpur: 'YPR',
  yeshwantpur: 'YPR',
  ypr: 'YPR',
  chennai: 'MAS',
  madras: 'MAS',
  'chennai central': 'MAS',
  mas: 'MAS',
  mysore: 'MYS',
  mysuru: 'MYS',
  mys: 'MYS',
  hyderabad: 'HYB',
  secunderabad: 'HYB',
  deccan: 'HYB',
  hyb: 'HYB',
  delhi: 'NDLS',
  'new delhi': 'NDLS',
  ndls: 'NDLS',
  mumbai: 'CSMT',
  bombay: 'CSMT',
  csmt: 'CSMT',
  vt: 'CSMT',
  kolkata: 'HWH',
  calcutta: 'HWH',
  howrah: 'HWH',
  hwh: 'HWH',
  kochi: 'ERS',
  cochin: 'ERS',
  ernakulam: 'ERS',
  ers: 'ERS',
  pune: 'PUNE',
  poona: 'PUNE',
};

export function resolveStationCodeServer(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const q = raw.trim().toLowerCase();
  if (!q) return null;
  if (STATION_ALIASES[q]) return STATION_ALIASES[q];

  const exactCode = stationsStore.find((s) => s.code.toLowerCase() === q);
  if (exactCode) return exactCode.code;

  const byText = stationsStore.find(
    (s) =>
      s.city.toLowerCase().includes(q) ||
      s.name.toLowerCase().includes(q) ||
      q.includes(s.city.toLowerCase()) ||
      q.includes(s.code.toLowerCase())
  );
  return byText ? byText.code : null;
}

export function normalizeTravelClass(raw?: string): TravelClass | null {
  if (!raw || typeof raw !== 'string') return null;
  const clean = raw.trim().toUpperCase();
  const map: Record<string, TravelClass> = {
    SL: 'SL',
    SLEEPER: 'SL',
    '3A': '3A',
    '3AC': '3A',
    'AC 3': '3A',
    'AC 3 TIER': '3A',
    'THIRD AC': '3A',
    '2A': '2A',
    '2AC': '2A',
    'AC 2': '2A',
    'AC 2 TIER': '2A',
    'SECOND AC': '2A',
    '1A': '1A',
    '1AC': '1A',
    'FIRST AC': '1A',
    'AC FIRST CLASS': '1A',
    CC: 'CC',
    'CHAIR CAR': 'CC',
    'AC CHAIR CAR': 'CC',
    EC: 'EC',
    'EXEC CHAIR CAR': 'EC',
    'EXECUTIVE': 'EC',
    '2S': '2S',
    'SECOND SITTING': '2S',
  };
  if (map[clean]) return map[clean];
  return ALL_TRAVEL_CLASSES.includes(clean as TravelClass) ? (clean as TravelClass) : null;
}

export function normalizeJourneyDate(raw?: string): string {
  if (!raw || typeof raw !== 'string') return getRelativeDate(1);
  const s = raw.trim().toLowerCase();
  if (s === 'today') return getRelativeDate(0);
  if (s === 'tomorrow') return getRelativeDate(1);
  if (s === 'day after tomorrow') return getRelativeDate(2);
  // DD-MM-YYYY
  const dmy = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(s);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return getRelativeDate(1);
}

function normalizeQuota(raw?: string): 'GN' | 'TQ' | 'LD' | 'SS' {
  const q = String(raw || 'GN').trim().toUpperCase();
  if (q === 'TQ' || q === 'TATKAL') return 'TQ';
  if (q === 'LD' || q === 'LADIES') return 'LD';
  if (q === 'SS' || q === 'SENIOR') return 'SS';
  return 'GN';
}

function getBerthLabel(classType: TravelClass, seatIndex: number): string {
  if (classType === 'CC' || classType === 'EC' || classType === '2S') {
    const opts = ['WS', 'AS', 'MS'];
    return opts[seatIndex % opts.length];
  }
  const berths = ['LB', 'MB', 'UB', 'LB', 'MB', 'UB', 'SL', 'SU'];
  return berths[seatIndex % berths.length];
}

function generateUniquePNR(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    const firstDigit = 2 + Math.floor(Math.random() * 7);
    let rest = '';
    for (let i = 0; i < 9; i++) rest += String(Math.floor(Math.random() * 10));
    const candidate = `${firstDigit}${rest}`;
    if (!bookingsStore.some((b) => b.pnr === candidate)) return candidate;
  }
  return `${2000000000 + (Date.now() % 7000000000)}`;
}

function isOwner(booking: PassengerBooking, user: VerifiedSessionUser): boolean {
  if (user.role === 'admin') return true;
  return (
    booking.userId === user.id ||
    booking.passengerEmail.toLowerCase() === user.email.toLowerCase()
  );
}

function pickClassOption(train: Train, preferred?: TravelClass | null) {
  if (preferred) {
    const match = train.classes.find((c) => c.classType === preferred);
    if (match) return match;
  }
  // Pick cheapest class available
  return [...train.classes].sort((a, b) => a.fare - b.fare)[0];
}

function toLegSummary(train: Train, preferredClass?: TravelClass | null): AgentRouteLegSummary {
  const cls = pickClassOption(train, preferredClass);
  return {
    trainNumber: train.number,
    trainName: train.name,
    trainType: train.type,
    originCode: train.originCode,
    destinationCode: train.destinationCode,
    departureTime: train.departureTime,
    arrivalTime: train.arrivalTime,
    durationMinutes: train.durationMinutes,
    distanceKm: train.distanceKm,
    classType: cls.classType,
    farePerPassenger: cls.fare,
    availabilityLabel: cls.availabilityLabel,
    availabilityCategory: cls.availabilityCategory,
    coachPrefix: cls.coachPrefix,
  };
}

function tagAndExplainRoutes(routes: AgentRouteOption[]): AgentRouteOption[] {
  if (routes.length === 0) return routes;

  const minFare = Math.min(...routes.map((r) => r.totalFarePerPassenger));
  const minDuration = Math.min(...routes.map((r) => r.totalDurationMinutes));
  const minStops = Math.min(...routes.map((r) => r.stopsCount));

  // Comfortable transfer: connecting routes with wait times 60..180 min
  const comfortableConnecting = routes.filter(
    (r) =>
      r.kind === 'connecting' &&
      r.interchanges.length > 0 &&
      r.interchanges.every((ic) => ic.waitMinutes >= 60 && ic.waitMinutes <= 180)
  );

  return routes.map((r) => {
    const tags: string[] = [];
    const reasons: string[] = [];
    if (r.totalFarePerPassenger === minFare) {
      tags.push('Cheapest');
      reasons.push(`lowest fare at ₹${r.totalFarePerPassenger.toLocaleString('en-IN')}`);
    }
    if (r.totalDurationMinutes === minDuration) {
      tags.push('Fastest');
      reasons.push(`shortest journey time (${formatDuration(r.totalDurationMinutes)})`);
    }
    if (r.stopsCount === minStops) {
      tags.push(r.stopsCount === 0 ? 'Direct' : 'Fewest Changes');
      reasons.push(
        r.stopsCount === 0
          ? 'no interchange required'
          : `minimum ${r.stopsCount} interchange${r.stopsCount > 1 ? 's' : ''}`
      );
    }
    if (comfortableConnecting.some((c) => c.id === r.id)) {
      tags.push('Comfortable Transfer');
      const waits = r.interchanges.map((ic) => formatDuration(ic.waitMinutes)).join(', ');
      reasons.push(`comfortable junction layover (${waits})`);
    }
    return {
      ...r,
      tags,
      reason:
        reasons.length > 0
          ? `Recommended for ${reasons.join(' and ')}.`
          : `${r.stopsCount === 0 ? 'Direct' : `${r.stopsCount} interchange`} option via Indian Railways network.`,
    };
  });
}

// --- Client-Server Synchronization ---

export function syncClientState(payload: {
  bookings?: PassengerBooking[];
  user?: VerifiedSessionUser | null;
}): void {
  if (payload.user) {
    const exists = usersStore.some((u) => u.id === payload.user!.id);
    if (!exists) {
      usersStore.push({
        id: payload.user.id,
        fullName: payload.user.fullName,
        email: payload.user.email,
        role: payload.user.role,
        memberSince: getRelativeDate(0),
      });
    }
  }
  if (Array.isArray(payload.bookings)) {
    let changed = false;
    for (const incoming of payload.bookings) {
      if (!incoming || !incoming.pnr || !incoming.trainNumber) continue;
      const idx = bookingsStore.findIndex((b) => b.pnr === incoming.pnr);
      if (idx === -1) {
        bookingsStore.unshift(hydrateBooking(incoming));
        changed = true;
      } else {
        // Never allow client sync to revert a Cancelled or Completed booking back to active
        const existing = bookingsStore[idx];
        if (existing.status === 'Cancelled' || existing.status === 'Completed') continue;
        if (incoming.status === 'Cancelled') {
          bookingsStore[idx] = { ...existing, status: 'Cancelled' };
          changed = true;
        }
      }
    }
    if (changed) persistDatabase();
  }
}

export function getPublicStations() {
  return stationsStore;
}

export function getPublicTrains() {
  return trainsStore;
}

export function getAllBookingsForUser(user: VerifiedSessionUser): PassengerBooking[] {
  return bookingsStore
    .filter((b) => isOwner(b, user))
    .map(hydrateBooking)
    .sort((a, b) => (b.bookedAt || '').localeCompare(a.bookedAt || '') || b.id.localeCompare(a.id));
}

export function getCancellationsForUser(user: VerifiedSessionUser): PersistedCancellationEntry[] {
  return cancellationsStore.filter((c) => user.role === 'admin' || c.userId === user.id);
}

export function getBookingByIdForUser(
  bookingId: string,
  user: VerifiedSessionUser
): { ok: boolean; errorCode?: string; error?: string; booking?: PassengerBooking } {
  const key = bookingId.trim();
  const found = bookingsStore.find((b) => b.id === key || b.pnr === key);
  if (!found) {
    return { ok: false, errorCode: 'NOT_FOUND', error: 'Booking record not found.' };
  }
  if (!isOwner(found, user)) {
    return {
      ok: false,
      errorCode: 'FORBIDDEN',
      error: 'You can only access bookings belonging to your signed-in passenger account.',
    };
  }
  return { ok: true, booking: hydrateBooking(found) };
}

// --- Authoritative Direct & Connecting Booking Engine ---

export interface CreateBookingLegInput {
  trainNumber: string;
  classType: TravelClass;
}

export function createAuthoritativeBooking(params: {
  verifiedUser: VerifiedSessionUser;
  legs: CreateBookingLegInput[];
  journeyDate: string;
  passengersCount: number;
  quota?: 'GN' | 'TQ' | 'LD' | 'SS';
  boardingStationCode?: string;
  passengerDetails?: AgentPassengerDetail[];
}): {
  ok: boolean;
  errorCode?: string;
  error?: string;
  booking?: PassengerBooking;
} {
  const { verifiedUser } = params;
  if (!Array.isArray(params.legs) || params.legs.length === 0 || params.legs.length > 3) {
    return {
      ok: false,
      errorCode: 'INVALID_LEGS',
      error: 'Please select between 1 and 3 valid train legs.',
    };
  }

  const journeyDate = normalizeJourneyDate(params.journeyDate);
  const passengersCount = Math.max(1, Math.min(6, Math.round(Number(params.passengersCount) || 1)));
  const quota = normalizeQuota(params.quota);

  // Normalize & validate passenger details
  const suppliedDetails = Array.isArray(params.passengerDetails) ? params.passengerDetails : [];
  const passengerDetails: AgentPassengerDetail[] = [];
  for (let i = 0; i < passengersCount; i++) {
    const raw = suppliedDetails[i];
    if (raw && typeof raw.name === 'string' && raw.name.trim().length >= 2) {
      const genderRaw = String(raw.gender || 'Other').trim().toLowerCase();
      const gender: 'Male' | 'Female' | 'Other' =
        genderRaw.startsWith('m') ? 'Male' : genderRaw.startsWith('f') ? 'Female' : 'Other';
      passengerDetails.push({
        name: raw.name.trim().slice(0, 80),
        age: Math.max(1, Math.min(120, Math.round(Number(raw.age) || 28))),
        gender,
        berthPreference: raw.berthPreference ? String(raw.berthPreference).slice(0, 20) : undefined,
      });
    } else if (i === 0) {
      passengerDetails.push({
        name: verifiedUser.fullName,
        age: 28,
        gender: 'Other',
      });
    } else {
      passengerDetails.push({
        name: `Passenger ${i + 1}`,
        age: 28,
        gender: 'Other',
      });
    }
  }

  // Validate every leg against authoritative trainsStore
  const resolvedTrains: { train: Train; cls: Train['classes'][number] }[] = [];
  for (const legInput of params.legs) {
    const trainNum = String(legInput.trainNumber || '').trim();
    const train = trainsStore.find((t) => t.number === trainNum);
    if (!train) {
      return {
        ok: false,
        errorCode: 'TRAIN_NOT_FOUND',
        error: `Train ${trainNum} was not found in the SmartRail schedule.`,
      };
    }
    if (train.active === false || train.status === 'Maintenance') {
      return {
        ok: false,
        errorCode: 'UNAVAILABLE',
        error:
          train.active === false
            ? `Train ${train.number} (${train.name}) is currently inactive and cannot be booked.`
            : `Train ${train.number} (${train.name}) is under Maintenance and cannot be booked.`,
      };
    }
    const requestedClass = normalizeTravelClass(legInput.classType);
    const cls = pickClassOption(train, requestedClass);
    resolvedTrains.push({ train, cls });
  }

  // Validate connecting layovers if multi-leg
  const interchanges: ConnectingInterchange[] = [];
  for (let i = 0; i < resolvedTrains.length - 1; i++) {
    const curr = resolvedTrains[i].train;
    const next = resolvedTrains[i + 1].train;
    if (curr.destinationCode !== next.originCode) {
      return {
        ok: false,
        errorCode: 'INVALID_CONNECTION',
        error: `Connecting legs must link at the same junction station (${curr.destinationCode} vs ${next.originCode}).`,
      };
    }
    const waitMinutes = computeLayoverMinutes(curr.arrivalTime, next.departureTime);
    if (waitMinutes < 30 || waitMinutes > 720) {
      return {
        ok: false,
        errorCode: 'INVALID_LAYOVER',
        error: `Interchange wait at ${curr.destinationCode} (${formatDuration(waitMinutes)}) is outside the valid boarding window.`,
      };
    }
    interchanges.push({
      stationCode: curr.destinationCode,
      arrivalTime: curr.arrivalTime,
      departureTime: next.departureTime,
      waitMinutes,
    });
  }

  // Duplicate active booking check
  const primaryTrain = resolvedTrains[0].train;
  const finalTrain = resolvedTrains[resolvedTrains.length - 1].train;
  const dup = bookingsStore.find(
    (b) =>
      b.userId === verifiedUser.id &&
      b.trainNumber === primaryTrain.number &&
      b.destinationCode === finalTrain.destinationCode &&
      b.journeyDate === journeyDate &&
      b.classType === resolvedTrains[0].cls.classType &&
      b.status !== 'Cancelled'
  );
  if (dup) {
    return {
      ok: false,
      errorCode: 'DUPLICATE_BOOKING',
      error: `Duplicate booking prevented: active PNR ${dup.pnr} already exists for this journey on ${formatDateDMY(journeyDate)}.`,
    };
  }

  // Build authoritative legs & allocate coaches/seats
  const bookingLegs: BookingLeg[] = [];
  let grandTotalFare = 0;
  let overallStatus: BookingStatus = 'Confirmed';

  for (const { train, cls } of resolvedTrains) {
    const seatBase = 1 + Math.floor(Math.random() * 48);
    const seats = passengerDetails
      .map((_, idx) => `${seatBase + idx} (${getBerthLabel(cls.classType, seatBase + idx)})`)
      .join(', ');
    const legQuotaFee = quota === 'TQ' ? 100 * passengersCount : 0;
    const subtotalFare = cls.fare * passengersCount + legQuotaFee;
    grandTotalFare += subtotalFare;

    if (cls.availabilityCategory === 'WL') {
      overallStatus = 'Waitlisted';
    } else if (cls.availabilityCategory === 'RAC' && overallStatus !== 'Waitlisted') {
      overallStatus = 'RAC';
    }

    bookingLegs.push({
      trainId: train.id,
      trainNumber: train.number,
      trainName: train.name,
      originCode: train.originCode,
      destinationCode: train.destinationCode,
      departureTime: train.departureTime,
      arrivalTime: train.arrivalTime,
      durationMinutes: train.durationMinutes,
      distanceKm: train.distanceKm,
      classType: cls.classType,
      coach: cls.coachPrefix,
      seats,
      platform: `Platform ${1 + Math.floor(Math.random() * 12)}`,
      farePerPassenger: cls.fare,
      subtotalFare,
    });

    if (cls.availabilityCategory === 'AVL') {
      const left = Math.max(0, cls.availableSeats - passengersCount);
      cls.availableSeats = left;
      cls.availabilityCategory = left > 0 ? 'AVL' : 'RAC';
      cls.availabilityLabel = left > 0 ? `AVL ${left}` : 'RAC 1';
    }
  }

  const pnr = generateUniquePNR();
  const isConnecting = bookingLegs.length > 1;
  const rawBoarding = params.boardingStationCode
    ? resolveStationCodeServer(params.boardingStationCode)
    : null;
  const boardingStationCode = rawBoarding || bookingLegs[0].originCode;
  const fareBreakdown = buildFareBreakdown(
    grandTotalFare,
    passengersCount,
    quota,
    bookingLegs[0].classType
  );

  const baseBooking: PassengerBooking = {
    id: `bk-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    pnr,
    userId: verifiedUser.id,
    passengerName: passengerDetails[0].name,
    passengerEmail: verifiedUser.email,
    trainId: bookingLegs[0].trainId,
    trainNumber: isConnecting
      ? bookingLegs.map((l) => l.trainNumber).join(' / ')
      : bookingLegs[0].trainNumber,
    trainName: isConnecting
      ? `${bookingLegs[0].originCode} → ${bookingLegs[bookingLegs.length - 1].destinationCode} Connecting (${bookingLegs.length} Legs)`
      : bookingLegs[0].trainName,
    originCode: bookingLegs[0].originCode,
    boardingStationCode,
    destinationCode: bookingLegs[bookingLegs.length - 1].destinationCode,
    journeyDate,
    departureTime: bookingLegs[0].departureTime,
    arrivalTime: bookingLegs[bookingLegs.length - 1].arrivalTime,
    classType: bookingLegs[0].classType,
    passengers: passengersCount,
    coach: isConnecting ? bookingLegs.map((l) => l.coach).join(' / ') : bookingLegs[0].coach,
    seats: isConnecting ? bookingLegs.map((l) => `${l.trainNumber}: ${l.seats}`).join(' | ') : bookingLegs[0].seats,
    quota,
    totalFare: grandTotalFare,
    status: overallStatus,
    bookedAt: getRelativeDate(0),
    platform: bookingLegs[0].platform,
    journeyType: isConnecting ? 'connecting' : 'direct',
    legs: bookingLegs,
    interchanges,
    passengerDetails,
    fareBreakdown,
  };

  const created: PassengerBooking = {
    ...baseBooking,
    qrReference: generateQrReference(baseBooking),
  };

  bookingsStore.unshift(created);
  persistDatabase();

  // Seed simulated tracking record for the first train leg if absent
  const firstLeg = bookingLegs[0];
  if (!trackingRegistry.has(firstLeg.trainNumber)) {
    const seq = getRouteSequenceForTrain(firstLeg.trainNumber);
    if (seq) {
      trackingRegistry.set(firstLeg.trainNumber, {
        bookingId: created.id,
        pnr: created.pnr,
        trainNumber: firstLeg.trainNumber,
        trainName: firstLeg.trainName,
        departureTime: firstLeg.departureTime,
        elapsedMinutes: Math.round(seq.totalDurationMinutes * 0.25),
        delayMinutes: 0,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  return { ok: true, booking: created };
}

// --- Simulated Cancellation Charge & Refund Engine ---

export function calculateCancellationEstimate(booking: PassengerBooking): CancellationEstimate {
  const disclaimer =
    'Simulated refund estimate for academic demonstration only. No actual bank refund is processed.';

  if (booking.status === 'Cancelled') {
    return {
      bookingId: booking.id,
      pnr: booking.pnr,
      eligible: false,
      reasonIfIneligible: 'This booking has already been cancelled.',
      totalFare: booking.totalFare,
      cancellationCharge: booking.cancellation?.cancellationCharge ?? 0,
      estimatedRefund: booking.cancellation?.estimatedRefund ?? 0,
      refundRuleApplied: booking.cancellation?.refundRuleApplied ?? 'Already cancelled',
      hoursUntilDeparture: 0,
      disclaimer,
    };
  }

  if (booking.status === 'Completed') {
    return {
      bookingId: booking.id,
      pnr: booking.pnr,
      eligible: false,
      reasonIfIneligible: 'Completed journeys are not eligible for cancellation.',
      totalFare: booking.totalFare,
      cancellationCharge: 0,
      estimatedRefund: 0,
      refundRuleApplied: 'Completed journey — ineligible',
      hoursUntilDeparture: 0,
      disclaimer,
    };
  }

  const depMins = parseTimeToMinutes(booking.departureTime) ?? 6 * 60;
  const depDate = new Date(`${booking.journeyDate}T00:00:00`);
  depDate.setMinutes(depMins);
  const hoursUntilDeparture = Math.max(
    0,
    Math.round((depDate.getTime() - Date.now()) / (1000 * 60 * 60))
  );

  let cancellationCharge = 0;
  let refundRuleApplied = '';

  if (booking.status === 'Waitlisted' || booking.status === 'RAC') {
    cancellationCharge = Math.min(booking.totalFare, 60 * Math.max(1, booking.passengers));
    refundRuleApplied = 'Waitlisted/RAC clerical fee (₹60 per passenger, simulated)';
  } else {
    const isAc = booking.classType !== 'SL' && booking.classType !== '2S';
    if (hoursUntilDeparture >= 48) {
      const pct = isAc ? 0.2 : 0.25;
      const floorPerPax = isAc ? 180 : 120;
      cancellationCharge = Math.max(
        Math.round(booking.totalFare * pct),
        floorPerPax * Math.max(1, booking.passengers)
      );
      refundRuleApplied = `Confirmed ${isAc ? 'AC' : 'Non-AC'} class, ≥48 hrs before departure (${Math.round(pct * 100)}% simulated charge, min ₹${floorPerPax}/pax)`;
    } else {
      cancellationCharge = Math.round(booking.totalFare * 0.5);
      refundRuleApplied = `Confirmed ticket, <48 hrs before departure (50% simulated charge)`;
    }
    cancellationCharge = Math.min(booking.totalFare, cancellationCharge);
  }

  const estimatedRefund = Math.max(0, booking.totalFare - cancellationCharge);

  return {
    bookingId: booking.id,
    pnr: booking.pnr,
    eligible: true,
    totalFare: booking.totalFare,
    cancellationCharge,
    estimatedRefund,
    refundRuleApplied,
    hoursUntilDeparture,
    disclaimer,
  };
}

export function cancelBookingAuthoritative(params: {
  bookingIdOrPnr: string;
  verifiedUser: VerifiedSessionUser;
  reason?: string;
  confirmed: boolean;
}): {
  ok: boolean;
  errorCode?: string;
  error?: string;
  booking?: PassengerBooking;
  cancellation?: PersistedCancellationEntry;
  estimate?: CancellationEstimate;
} {
  const key = params.bookingIdOrPnr.trim();
  const booking = bookingsStore.find((b) => b.id === key || b.pnr === key);
  if (!booking) {
    return {
      ok: false,
      errorCode: 'NOT_FOUND',
      error: `No booking record matched "${key}".`,
    };
  }
  if (!isOwner(booking, params.verifiedUser)) {
    return {
      ok: false,
      errorCode: 'FORBIDDEN',
      error: 'You can only cancel bookings belonging to your signed-in passenger account.',
    };
  }
  if (booking.status === 'Cancelled') {
    return {
      ok: false,
      errorCode: 'ALREADY_CANCELLED',
      error: `PNR ${booking.pnr} has already been cancelled. Duplicate cancellation requests are blocked.`,
      booking: hydrateBooking(booking),
    };
  }
  if (booking.status === 'Completed') {
    return {
      ok: false,
      errorCode: 'INELIGIBLE',
      error: `Completed journey PNR ${booking.pnr} cannot be cancelled.`,
    };
  }

  const estimate = calculateCancellationEstimate(booking);
  if (!params.confirmed) {
    return {
      ok: false,
      errorCode: 'CONFIRMATION_REQUIRED',
      error: `Please confirm cancelling PNR ${booking.pnr}. Estimated simulated refund: ₹${estimate.estimatedRefund.toLocaleString('en-IN')} after ₹${estimate.cancellationCharge.toLocaleString('en-IN')} simulated charge.`,
      estimate,
    };
  }

  const cleanReason =
    typeof params.reason === 'string' && params.reason.trim().length > 0
      ? params.reason.trim().slice(0, 160)
      : 'Cancelled by passenger';

  const record: CancellationRecord = {
    cancelledAt: new Date().toISOString(),
    reason: cleanReason,
    cancellationCharge: estimate.cancellationCharge,
    estimatedRefund: estimate.estimatedRefund,
    refundRuleApplied: estimate.refundRuleApplied,
    refundStatus: 'Simulated — Not Processed',
    cancelledBy: params.verifiedUser.email,
  };

  booking.status = 'Cancelled';
  booking.cancellation = record;

  const entry: PersistedCancellationEntry = {
    id: `can-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    bookingId: booking.id,
    pnr: booking.pnr,
    userId: booking.userId,
    trainNumber: booking.trainNumber,
    trainName: booking.trainName,
    journeyDate: booking.journeyDate,
    totalFare: booking.totalFare,
    ...record,
  };
  cancellationsStore.unshift(entry);
  persistDatabase();

  return {
    ok: true,
    booking: hydrateBooking(booking),
    cancellation: entry,
    estimate,
  };
}

export function lookupPnrAuthoritative(pnrInput: string, verifiedUser: VerifiedSessionUser) {
  const cleaned = pnrInput.replace(/\s+/g, '');
  if (!/^\d{10}$/.test(cleaned)) {
    return {
      ok: false,
      errorCode: 'INVALID_PNR',
      error: 'Please enter a valid 10-digit Indian Railway PNR number (for example, 4528193047).',
    };
  }

  const booking = bookingsStore.find((b) => b.pnr === cleaned);
  if (!booking) {
    return {
      ok: false,
      errorCode: 'NOT_FOUND',
      error: `No booking found in the database for PNR ${cleaned}. Check the 10-digit number and try again.`,
    };
  }

  if (!isOwner(booking, verifiedUser)) {
    return {
      ok: false,
      errorCode: 'FORBIDDEN',
      error: 'Access restricted: You can only enquire PNRs associated with your own signed-in passenger account.',
    };
  }

  const hydrated = hydrateBooking(booking);
  const firstTrainNum = hydrated.legs?.[0]?.trainNumber || hydrated.trainNumber.split('/')[0].trim();
  const trackRecord = trackingRegistry.get(firstTrainNum);
  const trackingSnapshot = trackRecord ? computeTrackingSnapshot(trackRecord) : null;
  const cancellationEstimate = calculateCancellationEstimate(hydrated);

  return {
    ok: true,
    disclosure: 'Demonstration booking and simulated tracking record.',
    booking: hydrated,
    cancellationEstimate,
    liveTracking: trackingSnapshot?.available
      ? {
          currentLocation: trackingSnapshot.currentLocationLabel,
          nextStation: trackingSnapshot.nextStation?.name || 'Arrived',
          delayStatus: trackingSnapshot.delayStatus,
          estimatedArrivalIST: `${trackingSnapshot.estimatedArrivalTime} IST`,
        }
      : null,
  };
}

// --- Backend Functions Called by Gemini ---

export function toolSearchTrains(args: Record<string, unknown>) {
  const from = args.from ? resolveStationCodeServer(String(args.from)) : null;
  const to = args.to ? resolveStationCodeServer(String(args.to)) : null;
  const journeyDate = normalizeJourneyDate(args.date ? String(args.date) : undefined);
  const passengers = Math.max(1, Math.min(6, Number(args.passengers) || 1));
  const preferredClass = args.travelClass ? normalizeTravelClass(String(args.travelClass)) : null;
  const arriveBeforeMins = args.arriveBeforeTime
    ? parseTimeToMinutes(String(args.arriveBeforeTime))
    : null;
  const departAfterMins = args.departAfterTime
    ? parseTimeToMinutes(String(args.departAfterTime))
    : null;
  const onlyAvailable = Boolean(args.onlyAvailable);
  const sortBy = String(args.sortBy || 'departure').toLowerCase();

  if (args.from && !from) {
    return {
      found: false,
      error: `Origin station "${args.from}" is not in the SmartRail 2.0 demonstration network. Available stations: ${stationsStore.map((s) => `${s.city} (${s.code})`).join(', ')}.`,
      trains: [],
      routeOptions: [] as AgentRouteOption[],
    };
  }
  if (args.to && !to) {
    return {
      found: false,
      error: `Destination station "${args.to}" is not in the SmartRail 2.0 demonstration network. Available stations: ${stationsStore.map((s) => `${s.city} (${s.code})`).join(', ')}.`,
      trains: [],
      routeOptions: [] as AgentRouteOption[],
    };
  }

  let matches = trainsStore.filter((t) => {
    if (t.active === false) return false;
    if (from && t.originCode !== from) return false;
    if (to && t.destinationCode !== to) return false;
    if (preferredClass && !t.classes.some((c) => c.classType === preferredClass)) return false;
    if (arriveBeforeMins !== null) {
      const arr = parseTimeToMinutes(t.arrivalTime);
      if (arr === null || arr > arriveBeforeMins) return false;
    }
    if (departAfterMins !== null) {
      const dep = parseTimeToMinutes(t.departureTime);
      if (dep === null || dep < departAfterMins) return false;
    }
    if (onlyAvailable) {
      const candidateClasses = preferredClass
        ? t.classes.filter((c) => c.classType === preferredClass)
        : t.classes;
      const hasSeats = candidateClasses.some(
        (c) => c.availabilityCategory === 'AVL' && c.availableSeats >= passengers
      );
      if (!hasSeats) return false;
    }
    return true;
  });

  if (sortBy === 'fare' || sortBy === 'cheapest') {
    matches = [...matches].sort((a, b) => {
      const fa = pickClassOption(a, preferredClass).fare;
      const fb = pickClassOption(b, preferredClass).fare;
      return fa - fb;
    });
  } else if (sortBy === 'duration' || sortBy === 'fastest') {
    matches = [...matches].sort((a, b) => a.durationMinutes - b.durationMinutes);
  } else {
    matches = [...matches].sort((a, b) => a.departureTime.localeCompare(b.departureTime));
  }

  const routeOptions: AgentRouteOption[] = tagAndExplainRoutes(
    matches.slice(0, 6).map((t) => {
      const leg = toLegSummary(t, preferredClass);
      return {
        id: `dir-${t.number}`,
        kind: 'direct',
        label: `${t.number} · ${t.name}`,
        tags: [],
        reason: '',
        totalDurationMinutes: t.durationMinutes,
        totalFarePerPassenger: leg.farePerPassenger,
        stopsCount: 0,
        legs: [leg],
        interchanges: [],
      };
    })
  );

  return {
    found: matches.length > 0,
    disclosure: 'Simulated Indian Railway demonstration data — NOT live IRCTC schedules or seats.',
    query: {
      from: from || 'ANY',
      to: to || 'ANY',
      journeyDateISO: journeyDate,
      journeyDateDMY: formatDateDMY(journeyDate),
      passengers,
      travelClass: preferredClass || 'ALL',
      arriveBeforeTime: args.arriveBeforeTime || null,
      onlyAvailable,
    },
    trainsCount: matches.length,
    trains: matches.map((t) => ({
      trainNumber: t.number,
      trainName: t.name,
      type: t.type,
      from: t.originCode,
      to: t.destinationCode,
      departureIST: `${t.departureTime} IST`,
      arrivalIST: `${t.arrivalTime} IST`,
      duration: formatDuration(t.durationMinutes),
      durationMinutes: t.durationMinutes,
      distanceKm: t.distanceKm,
      status: t.status,
      daysOfOperation: t.daysOfOperation,
      classes: t.classes.map((c) => ({
        classType: c.classType,
        fareINR: c.fare,
        availability: c.availabilityLabel,
        category: c.availabilityCategory,
        availableSeats: c.availableSeats,
      })),
    })),
    routeOptions,
  };
}

export function toolSearchConnectingRoutes(args: Record<string, unknown>) {
  const from = resolveStationCodeServer(String(args.from || ''));
  const to = resolveStationCodeServer(String(args.to || ''));
  const journeyDate = normalizeJourneyDate(args.date ? String(args.date) : undefined);
  const passengers = Math.max(1, Math.min(6, Number(args.passengers) || 1));
  const preferredClass = args.travelClass ? normalizeTravelClass(String(args.travelClass)) : null;
  const maxInterchanges = Math.max(1, Math.min(2, Number(args.maxInterchanges) || 2));
  const minLayover = Math.max(30, Number(args.minLayoverMinutes) || 35);
  const maxLayover = Math.min(720, Number(args.maxLayoverMinutes) || 480);

  if (!from || !to || from === to) {
    return {
      found: false,
      error: 'Please provide two different valid Indian railway stations (e.g., MYS to NDLS, SBC to HWH).',
      routeOptions: [] as AgentRouteOption[],
    };
  }

  const active = trainsStore.filter((t) => t.active !== false && t.status !== 'Maintenance');
  const results: AgentRouteOption[] = [];

  const firstLegs = active.filter((t) => t.originCode === from && t.destinationCode !== to);
  for (const leg1 of firstLegs) {
    const hub = leg1.destinationCode;
    const secondLegs = active.filter((t) => t.originCode === hub && t.destinationCode === to);
    for (const leg2 of secondLegs) {
      const wait1 = computeLayoverMinutes(leg1.arrivalTime, leg2.departureTime);
      if (wait1 >= minLayover && wait1 <= maxLayover) {
        const s1 = toLegSummary(leg1, preferredClass);
        const s2 = toLegSummary(leg2, preferredClass);
        results.push({
          id: `conn-${leg1.number}-${leg2.number}`,
          kind: 'connecting',
          label: `${from} → ${hub} → ${to}`,
          tags: [],
          reason: '',
          totalDurationMinutes: leg1.durationMinutes + wait1 + leg2.durationMinutes,
          totalFarePerPassenger: s1.farePerPassenger + s2.farePerPassenger,
          stopsCount: 1,
          legs: [s1, s2],
          interchanges: [
            {
              stationCode: hub,
              arrivalTime: leg1.arrivalTime,
              departureTime: leg2.departureTime,
              waitMinutes: wait1,
            },
          ],
        });
      }
    }
  }

  if (maxInterchanges >= 2 && results.length < 4) {
    for (const leg1 of firstLegs) {
      const hub1 = leg1.destinationCode;
      const midLegs = active.filter(
        (t) => t.originCode === hub1 && t.destinationCode !== from && t.destinationCode !== to
      );
      for (const leg2 of midLegs) {
        const wait1 = computeLayoverMinutes(leg1.arrivalTime, leg2.departureTime);
        if (wait1 < minLayover || wait1 > maxLayover) continue;
        const hub2 = leg2.destinationCode;
        const finalLegs = active.filter((t) => t.originCode === hub2 && t.destinationCode === to);
        for (const leg3 of finalLegs) {
          const wait2 = computeLayoverMinutes(leg2.arrivalTime, leg3.departureTime);
          if (wait2 < minLayover || wait2 > maxLayover) continue;
          const s1 = toLegSummary(leg1, preferredClass);
          const s2 = toLegSummary(leg2, preferredClass);
          const s3 = toLegSummary(leg3, preferredClass);
          results.push({
            id: `conn-${leg1.number}-${leg2.number}-${leg3.number}`,
            kind: 'connecting',
            label: `${from} → ${hub1} → ${hub2} → ${to}`,
            tags: [],
            reason: '',
            totalDurationMinutes:
              leg1.durationMinutes + wait1 + leg2.durationMinutes + wait2 + leg3.durationMinutes,
            totalFarePerPassenger: s1.farePerPassenger + s2.farePerPassenger + s3.farePerPassenger,
            stopsCount: 2,
            legs: [s1, s2, s3],
            interchanges: [
              {
                stationCode: hub1,
                arrivalTime: leg1.arrivalTime,
                departureTime: leg2.departureTime,
                waitMinutes: wait1,
              },
              {
                stationCode: hub2,
                arrivalTime: leg2.arrivalTime,
                departureTime: leg3.departureTime,
                waitMinutes: wait2,
              },
            ],
          });
        }
      }
    }
  }

  const tagged = tagAndExplainRoutes(
    results
      .sort((a, b) => a.stopsCount - b.stopsCount || a.totalDurationMinutes - b.totalDurationMinutes)
      .slice(0, 5)
  );

  return {
    found: tagged.length > 0,
    disclosure: 'Simulated connecting journeys — layover windows validated (35 min to 8 hrs).',
    query: { from, to, journeyDateDMY: formatDateDMY(journeyDate), passengers },
    routesCount: tagged.length,
    routeOptions: tagged,
  };
}

export function toolCheckSeatAvailability(args: Record<string, unknown>) {
  const rawNumbers = Array.isArray(args.trainNumbers)
    ? args.trainNumbers.map(String)
    : args.trainNumber
    ? [String(args.trainNumber)]
    : [];
  const requestedClass = args.travelClass ? normalizeTravelClass(String(args.travelClass)) : null;
  const passengers = Math.max(1, Math.min(6, Number(args.passengers) || 1));
  const journeyDate = normalizeJourneyDate(args.journeyDate ? String(args.journeyDate) : undefined);

  if (rawNumbers.length === 0) {
    return { ok: false, error: 'Please provide at least one 5-digit train number to check.' };
  }

  const legChecks = rawNumbers.map((num) => {
    const clean = num.trim();
    const train = trainsStore.find((t) => t.number === clean);
    if (!train) {
      return { trainNumber: clean, found: false, error: `Train ${clean} was not found.` };
    }
    if (train.status === 'Maintenance') {
      return {
        trainNumber: train.number,
        trainName: train.name,
        found: true,
        bookable: false,
        status: train.status,
        reason: 'This train is currently marked under Maintenance and cannot be booked.',
      };
    }

    const cls = pickClassOption(train, requestedClass);
    const hasExactClass = requestedClass
      ? train.classes.some((c) => c.classType === requestedClass)
      : true;
    const isConfirmedAvailable =
      cls.availabilityCategory === 'AVL' && cls.availableSeats >= passengers;

    return {
      trainNumber: train.number,
      trainName: train.name,
      originCode: train.originCode,
      destinationCode: train.destinationCode,
      found: true,
      bookable: true,
      status: train.status,
      requestedClassMatched: hasExactClass,
      checkedClass: cls.classType,
      farePerPassengerINR: cls.fare,
      availabilityLabel: cls.availabilityLabel,
      availabilityCategory: cls.availabilityCategory,
      availableSeats: cls.availableSeats,
      canConfirmAllPassengers: isConfirmedAvailable,
      allClasses: train.classes.map((c) => ({
        classType: c.classType,
        fareINR: c.fare,
        availability: c.availabilityLabel,
        category: c.availabilityCategory,
        availableSeats: c.availableSeats,
      })),
    };
  });

  const allBookable = legChecks.every((c) => c.found && c.bookable);

  return {
    ok: true,
    disclosure: 'Demonstration AVL/RAC/WL availability — NOT live IRCTC seat inventory.',
    journeyDateDMY: formatDateDMY(journeyDate),
    passengers,
    allLegsBookable: allBookable,
    legs: legChecks,
  };
}

export function toolGetTrainDetails(args: Record<string, unknown>) {
  const query = String(args.trainNumberOrName || '').trim().toLowerCase();
  if (!query) {
    return { found: false, error: 'Please specify a train number or train name.' };
  }

  const train = trainsStore.find(
    (t) =>
      t.number === query ||
      t.name.toLowerCase().includes(query) ||
      query.includes(t.number)
  );
  if (!train) {
    return {
      found: false,
      error: `No train matched "${args.trainNumberOrName}". Available train numbers include ${trainsStore.slice(0, 8).map((t) => t.number).join(', ')}.`,
    };
  }

  const trackRecord = trackingRegistry.get(train.number);
  const seq = getRouteSequenceForTrain(train.number);
  const liveSnapshot: LiveTrackingSnapshot | null = trackRecord
    ? computeTrackingSnapshot(trackRecord)
    : seq
    ? computeTrackingSnapshot({
        trainNumber: train.number,
        trainName: train.name,
        departureTime: train.departureTime,
        elapsedMinutes: Math.round(seq.totalDurationMinutes * 0.42),
        delayMinutes: 0,
      })
    : null;

  return {
    found: true,
    disclosure: 'Simulated demonstration schedule and tracking feed.',
    train: {
      number: train.number,
      name: train.name,
      type: train.type,
      from: train.originCode,
      to: train.destinationCode,
      departureIST: `${train.departureTime} IST`,
      arrivalIST: `${train.arrivalTime} IST`,
      duration: formatDuration(train.durationMinutes),
      distanceKm: train.distanceKm,
      stops: train.stops,
      daysOfOperation: train.daysOfOperation,
      status: train.status,
      onTimePercent: train.onTimePercent,
      amenities: train.amenities,
      classes: train.classes.map((c) => ({
        classType: c.classType,
        fareINR: c.fare,
        availability: c.availabilityLabel,
        category: c.availabilityCategory,
      })),
    },
    liveTracking: liveSnapshot?.available
      ? {
          currentLocation: liveSnapshot.currentLocationLabel,
          nextStation: liveSnapshot.nextStation?.name || 'Arrived',
          delayMinutes: liveSnapshot.delayMinutes,
          delayStatus: liveSnapshot.delayStatus,
          remainingMinutes: liveSnapshot.remainingMinutes,
          estimatedArrivalIST: `${liveSnapshot.estimatedArrivalTime} IST`,
        }
      : { available: false },
  };
}

export function toolCalculateTotalFare(
  args: Record<string, unknown>,
  verifiedUser: VerifiedSessionUser | null
) {
  const rawLegs = Array.isArray(args.legs) ? args.legs : [];
  if (rawLegs.length === 0) {
    return { ok: false, error: 'At least one train leg (trainNumber + classType) is required.' };
  }

  const passengersCount = Math.max(1, Math.min(6, Number(args.passengers) || 1));
  const quota = normalizeQuota(args.quota ? String(args.quota) : 'GN');
  const journeyDate = normalizeJourneyDate(args.journeyDate ? String(args.journeyDate) : undefined);

  const rawDetails = Array.isArray(args.passengerDetails) ? args.passengerDetails : [];
  const passengerDetails: AgentPassengerDetail[] = rawDetails
    .slice(0, 6)
    .map((item) => {
      const rec = item as Record<string, unknown>;
      const genderRaw = String(rec.gender || 'Other').trim().toLowerCase();
      const gender: 'Male' | 'Female' | 'Other' =
        genderRaw.startsWith('m') ? 'Male' : genderRaw.startsWith('f') ? 'Female' : 'Other';
      return {
        name: String(rec.name || '').trim().slice(0, 80),
        age: Math.max(1, Math.min(120, Number(rec.age) || 0)),
        gender,
        berthPreference: rec.berthPreference ? String(rec.berthPreference).slice(0, 20) : undefined,
      };
    })
    .filter((p) => p.name.length > 0 && p.age > 0);

  const resolvedLegs: AgentRouteLegSummary[] = [];
  for (const rawLeg of rawLegs) {
    const legRec = rawLeg as Record<string, unknown>;
    const trainNum = String(legRec.trainNumber || '').trim();
    const train = trainsStore.find((t) => t.number === trainNum);
    if (!train) {
      return { ok: false, error: `Train ${trainNum} was not found.` };
    }
    if (train.status === 'Maintenance') {
      return { ok: false, error: `Train ${train.number} (${train.name}) is under Maintenance and unavailable.` };
    }
    const requestedClass = normalizeTravelClass(legRec.classType ? String(legRec.classType) : undefined);
    const chosen = pickClassOption(train, requestedClass);
    resolvedLegs.push({
      trainNumber: train.number,
      trainName: train.name,
      trainType: train.type,
      originCode: train.originCode,
      destinationCode: train.destinationCode,
      departureTime: train.departureTime,
      arrivalTime: train.arrivalTime,
      durationMinutes: train.durationMinutes,
      distanceKm: train.distanceKm,
      classType: chosen.classType,
      farePerPassenger: chosen.fare,
      availabilityLabel: chosen.availabilityLabel,
      availabilityCategory: chosen.availabilityCategory,
      coachPrefix: chosen.coachPrefix,
    });
  }

  const baseFarePerPax = resolvedLegs.reduce((sum, l) => sum + l.farePerPassenger, 0);
  const baseFareTotal = baseFarePerPax * passengersCount;
  const reservationFee = quota === 'TQ' ? 100 * passengersCount * resolvedLegs.length : 0;
  const totalFare = baseFareTotal + reservationFee;

  const notes: string[] = [
    'Demonstration booking — no real payment is charged or processed.',
    'Fare calculated from SmartRail 2.0 backend schedule in ₹ INR.',
  ];
  if (quota === 'TQ') {
    notes.push('Tatkal (TQ) simulated surcharge of ₹100 per passenger per leg included.');
  }

  // Create server-side confirmation token if passenger is authenticated and details are provided
  let pendingBooking: AgentPendingBooking | undefined;
  const hasCompletePassengerInfo =
    passengerDetails.length >= passengersCount &&
    passengerDetails.every((p) => p.name.length >= 2 && p.age >= 1);

  if (verifiedUser && hasCompletePassengerInfo) {
    // Check duplicate active bookings first
    for (const leg of resolvedLegs) {
      const dup = bookingsStore.find(
        (b) =>
          b.userId === verifiedUser.id &&
          b.trainNumber === leg.trainNumber &&
          b.journeyDate === journeyDate &&
          b.classType === leg.classType &&
          b.status !== 'Cancelled'
      );
      if (dup) {
        return {
          ok: false,
          duplicateFound: true,
          error: `Duplicate booking detected: You already have an active booking (PNR ${dup.pnr}) on Train ${dup.trainNumber} for ${formatDateDMY(journeyDate)} in class ${dup.classType}.`,
        };
      }
    }

    const token = `sr_cfm_${crypto.randomBytes(12).toString('hex')}`;
    const expiresAtMs = Date.now() + CONFIRMATION_TTL_MS;
    pendingBooking = {
      confirmationToken: token,
      journeyDate,
      passengersCount,
      quota,
      passengerDetails: passengerDetails.slice(0, passengersCount),
      legs: resolvedLegs,
      baseFareTotal,
      reservationFee,
      totalFare,
      expiresAt: new Date(expiresAtMs).toISOString(),
      notes,
    };

    pendingConfirmations.set(token, {
      booking: pendingBooking,
      userId: verifiedUser.id,
      userEmail: verifiedUser.email,
      consumed: false,
      expiresAtMs,
    });
  }

  return {
    ok: true,
    disclosure: 'Demonstration fare breakdown only — NOT live IRCTC billing.',
    journeyDateDMY: formatDateDMY(journeyDate),
    passengersCount,
    quota,
    legs: resolvedLegs,
    baseFareTotalINR: baseFareTotal,
    reservationFeeINR: reservationFee,
    totalFareINR: totalFare,
    passengerDetailsComplete: hasCompletePassengerInfo,
    authenticated: Boolean(verifiedUser),
    confirmationToken: pendingBooking?.confirmationToken || null,
    pendingBooking,
    nextStep: !verifiedUser
      ? 'ASK_USER_TO_SIGN_IN'
      : !hasCompletePassengerInfo
      ? 'COLLECT_MISSING_PASSENGER_DETAILS'
      : 'ASK_EXPLICIT_CONFIRMATION',
  };
}

export function toolGetPnrStatus(
  args: Record<string, unknown>,
  verifiedUser: VerifiedSessionUser | null
) {
  if (!verifiedUser) {
    return {
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in first so SmartRail can securely verify ownership of your PNR booking.',
    };
  }

  return lookupPnrAuthoritative(String(args.pnr || ''), verifiedUser);
}

export function toolGetMyBookings(
  args: Record<string, unknown>,
  verifiedUser: VerifiedSessionUser | null
) {
  if (!verifiedUser) {
    return {
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in to view your previous and upcoming SmartRail bookings.',
    };
  }

  const statusFilter = String(args.statusFilter || 'all').trim().toLowerCase();
  let mine = bookingsStore.filter((b) => isOwner(b, verifiedUser));
  if (statusFilter !== 'all') {
    mine = mine.filter((b) => b.status.toLowerCase() === statusFilter);
  }

  return {
    ok: true,
    passengerName: verifiedUser.fullName,
    count: mine.length,
    bookings: mine.map((b) => ({
      pnr: b.pnr,
      trainNumber: b.trainNumber,
      trainName: b.trainName,
      route: `${b.originCode} → ${b.destinationCode}`,
      journeyDateDMY: formatDateDMY(b.journeyDate),
      departureIST: `${b.departureTime} IST`,
      classType: b.classType,
      passengers: b.passengers,
      coach: b.coach,
      seats: b.seats,
      totalFareINR: b.totalFare,
      status: b.status,
    })),
    rawBookings: mine,
  };
}

export function executeConfirmedBooking(
  confirmationToken: string,
  verifiedUser: VerifiedSessionUser | null
): {
  ok: boolean;
  errorCode?: string;
  error?: string;
  tickets?: PassengerBooking[];
  alreadyProcessed?: boolean;
} {
  if (!verifiedUser) {
    return {
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'You must be signed in before a railway ticket can be booked.',
    };
  }

  const record = pendingConfirmations.get(confirmationToken);
  if (!record) {
    return {
      ok: false,
      errorCode: 'INVALID_TOKEN',
      error: 'No active booking summary was found for confirmation. Please review and calculate your fare first.',
    };
  }

  if (record.userId !== verifiedUser.id && verifiedUser.role !== 'admin') {
    return {
      ok: false,
      errorCode: 'FORBIDDEN',
      error: 'This booking summary belongs to another passenger session.',
    };
  }

  if (record.consumed && record.createdTickets) {
    return {
      ok: true,
      alreadyProcessed: true,
      tickets: record.createdTickets,
    };
  }

  if (record.expiresAtMs < Date.now()) {
    pendingConfirmations.delete(confirmationToken);
    return {
      ok: false,
      errorCode: 'EXPIRED',
      error: 'That booking summary expired after 15 minutes. Please re-check availability and fare.',
    };
  }

  const pending = record.booking;
  const creation = createAuthoritativeBooking({
    verifiedUser,
    legs: pending.legs.map((l) => ({
      trainNumber: l.trainNumber,
      classType: l.classType,
    })),
    journeyDate: pending.journeyDate,
    passengersCount: pending.passengersCount,
    quota: pending.quota,
    boardingStationCode: pending.legs[0]?.originCode,
    passengerDetails: pending.passengerDetails,
  });

  if (!creation.ok || !creation.booking) {
    return {
      ok: false,
      errorCode: creation.errorCode,
      error: creation.error || 'Could not create confirmed booking.',
    };
  }

  const createdTickets = [creation.booking];
  record.consumed = true;
  record.createdTickets = createdTickets;

  return { ok: true, tickets: createdTickets };
}

export function toolCancelBooking(
  args: Record<string, unknown>,
  verifiedUser: VerifiedSessionUser | null,
  explicitCancelConfirmed: boolean
) {
  if (!verifiedUser) {
    return {
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in before requesting a booking cancellation.',
    };
  }

  const pnr = String(args.pnr || '').replace(/\s+/g, '');
  if (!/^\d{10}$/.test(pnr)) {
    return { ok: false, error: 'Please provide a valid 10-digit PNR number to cancel.' };
  }

  const result = cancelBookingAuthoritative({
    bookingIdOrPnr: pnr,
    verifiedUser,
    reason: typeof args.reason === 'string' ? args.reason : 'Cancelled via SmartRail Enquiry Counter',
    confirmed: explicitCancelConfirmed,
  });

  if (!result.ok) {
    if (result.errorCode === 'CONFIRMATION_REQUIRED') {
      return {
        ok: false,
        status: 'CONFIRMATION_REQUIRED',
        message: result.error,
        estimate: result.estimate,
      };
    }
    return { ok: false, errorCode: result.errorCode, error: result.error };
  }

  return {
    ok: true,
    disclosure: 'Demonstration cancellation completed — no real bank refund processed.',
    cancelledBooking: result.booking,
    cancellationRecord: result.cancellation,
  };
}

export function toolGetLiveTracking(
  trainNumber?: string,
  fallbackSnapshot?: LiveTrackingSnapshot | null
) {
  const key = (trainNumber || fallbackSnapshot?.trainNumber || '12028').toUpperCase();
  const record = trackingRegistry.get(key);
  let snapshot: LiveTrackingSnapshot | null = null;
  if (record) {
    snapshot = computeTrackingSnapshot(record);
  } else if (fallbackSnapshot && fallbackSnapshot.trainNumber === key) {
    snapshot = fallbackSnapshot;
  } else {
    const seq = getRouteSequenceForTrain(key);
    if (seq) {
      snapshot = computeTrackingSnapshot({
        trainNumber: key,
        trainName: seq.corridorName,
        departureTime: '06:00',
        elapsedMinutes: Math.round(seq.totalDurationMinutes * 0.42),
        delayMinutes: 0,
      });
    }
  }

  if (!snapshot || !snapshot.available) {
    return {
      available: false,
      error: `Simulated live tracking data is unavailable for train ${key}.`,
    };
  }

  return {
    available: true,
    disclosure: 'Simulated Indian Railway demonstration tracking — NOT live IRCTC or NTES GPS.',
    trainNumber: snapshot.trainNumber,
    trainName: snapshot.trainName,
    currentLocation: snapshot.currentLocationLabel,
    previousStations: snapshot.previousStations.map((s) => `${s.name} (${s.code})`),
    nextStation: snapshot.nextStation
      ? `${snapshot.nextStation.name} (${snapshot.nextStation.code}), ${snapshot.nextStation.platform}`
      : 'Arrived at destination',
    destination: snapshot.destination
      ? `${snapshot.destination.name} (${snapshot.destination.code}), ${snapshot.destination.platform}`
      : null,
    remainingMinutes: snapshot.remainingMinutes,
    remainingDistanceKm: snapshot.remainingDistanceKm,
    delayMinutes: snapshot.delayMinutes,
    delayStatus: snapshot.delayStatus,
    scheduledArrivalIST: `${snapshot.scheduledArrivalTime} IST`,
    estimatedArrivalIST: `${snapshot.estimatedArrivalTime} IST`,
    progressPercent: snapshot.progressPercent,
  };
}

// =========================================================================
// ADMIN DASHBOARD & RAILWAY OPERATIONS MANAGEMENT (RBAC ENFORCED ON SERVER)
// =========================================================================

const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const VALID_TRAIN_TYPES: ReadonlySet<TrainType> = new Set([
  'Vande Bharat',
  'Rajdhani / Shatabdi',
  'Superfast Express',
  'Mail / Express',
]);
const VALID_TRAIN_STATUSES: ReadonlySet<TrainStatus> = new Set([
  'On Schedule',
  'Delayed',
  'Maintenance',
]);
const VALID_BOOKING_STATUSES: ReadonlySet<BookingStatus> = new Set([
  'Confirmed',
  'RAC',
  'Waitlisted',
  'Completed',
  'Cancelled',
]);
const VALID_CLASSES: ReadonlySet<TravelClass> = new Set(ALL_TRAVEL_CLASSES);

function parseTimeToMins(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function appendAuditLog(
  actor: VerifiedSessionUser,
  action: string,
  entityType: AdminAuditLogEntry['entityType'],
  entityId: string,
  summary: string
): AdminAuditLogEntry {
  const entry: AdminAuditLogEntry = {
    id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    actorId: actor.id,
    actorEmail: actor.email,
    actorName: actor.fullName,
    action,
    entityType,
    entityId,
    summary,
  };
  auditLogsStore.unshift(entry);
  if (auditLogsStore.length > 200) {
    auditLogsStore.length = 200;
  }
  return entry;
}

export function getPublicSchedules(): ManagedTrainSchedule[] {
  return schedulesStore;
}

export function getAdminOverviewStats(): AdminOverviewData {
  const passengers = usersStore.filter((u) => u.role === 'passenger');
  const activeTrains = trainsStore.filter((t) => t.active !== false && t.status !== 'Maintenance');
  const confirmedBookings = bookingsStore.filter((b) => b.status === 'Confirmed').length;
  const waitlistedBookings = bookingsStore.filter(
    (b) => b.status === 'Waitlisted' || b.status === 'RAC'
  ).length;
  const completedBookings = bookingsStore.filter((b) => b.status === 'Completed').length;
  const cancelledBookings = bookingsStore.filter((b) => b.status === 'Cancelled').length;
  const activeRevenue = bookingsStore
    .filter((b) => b.status !== 'Cancelled')
    .reduce((sum, b) => sum + b.totalFare, 0);

  const statusMap = new Map<string, number>();
  const typeMap = new Map<string, number>();
  for (const t of trainsStore) {
    statusMap.set(t.status, (statusMap.get(t.status) || 0) + 1);
    typeMap.set(t.type, (typeMap.get(t.type) || 0) + 1);
  }

  return {
    totalPassengers: passengers.length,
    totalTrains: trainsStore.length,
    activeTrains: activeTrains.length,
    totalStations: stationsStore.length,
    totalBookings: bookingsStore.length,
    confirmedBookings,
    waitlistedBookings,
    completedBookings,
    cancelledBookings,
    activeRevenue,
    trainStatusBreakdown: Array.from(statusMap.entries()).map(([label, count]) => ({
      label,
      count,
    })),
    trainTypeBreakdown: Array.from(typeMap.entries()).map(([label, count]) => ({ label, count })),
    bookingStatusBreakdown: [
      { label: 'Confirmed', count: confirmedBookings },
      { label: 'RAC / Waitlisted', count: waitlistedBookings },
      { label: 'Completed', count: completedBookings },
      { label: 'Cancelled', count: cancelledBookings },
    ],
    recentBookings: bookingsStore.slice(0, 8).map(hydrateBooking),
    recentAuditLogs: auditLogsStore.slice(0, 8),
  };
}

export function adminGetAuditLogs(): AdminAuditLogEntry[] {
  return auditLogsStore;
}

export function adminCreateTrain(
  actor: VerifiedSessionUser,
  input: Record<string, unknown>
): { ok: boolean; status: number; error?: string; train?: Train } {
  const number = String(input.number || '')
    .trim()
    .toUpperCase();
  const name = String(input.name || '').trim();
  const originCode = String(input.originCode || '')
    .trim()
    .toUpperCase();
  const destinationCode = String(input.destinationCode || '')
    .trim()
    .toUpperCase();
  const departureTime = String(input.departureTime || '').trim();
  const arrivalTime = String(input.arrivalTime || '').trim();
  const daysOfOperation = String(input.daysOfOperation || 'Daily').trim();
  const type = String(input.type || 'Superfast Express') as TrainType;
  const trainStatus = String(input.status || 'On Schedule') as TrainStatus;
  const active = input.active !== false;
  const durationMinutes = Number(input.durationMinutes);
  const distanceKm = Number(input.distanceKm || 300);

  if (!/^[A-Z0-9]{3,8}$/.test(number)) {
    return { ok: false, status: 400, error: 'Train number must be 3–8 alphanumeric characters.' };
  }
  if (trainsStore.some((t) => t.number.toUpperCase() === number)) {
    return { ok: false, status: 409, error: `Train number ${number} already exists.` };
  }
  if (name.length < 3 || name.length > 80) {
    return { ok: false, status: 400, error: 'Train name must be 3–80 characters.' };
  }
  if (!VALID_TRAIN_TYPES.has(type)) {
    return { ok: false, status: 400, error: 'Invalid train type.' };
  }
  if (!VALID_TRAIN_STATUSES.has(trainStatus)) {
    return { ok: false, status: 400, error: 'Invalid train status.' };
  }
  if (originCode === destinationCode) {
    return { ok: false, status: 400, error: 'Source and destination stations must be different.' };
  }
  if (!stationsStore.some((s) => s.code === originCode)) {
    return { ok: false, status: 400, error: `Source station ${originCode} does not exist.` };
  }
  if (!stationsStore.some((s) => s.code === destinationCode)) {
    return {
      ok: false,
      status: 400,
      error: `Destination station ${destinationCode} does not exist.`,
    };
  }
  if (!HHMM_REGEX.test(departureTime) || !HHMM_REGEX.test(arrivalTime)) {
    return { ok: false, status: 400, error: 'Departure and arrival must use HH:MM (24h IST).' };
  }
  if (!Number.isFinite(durationMinutes) || durationMinutes < 15 || durationMinutes > 4000) {
    return { ok: false, status: 400, error: 'Duration must be between 15 and 4000 minutes.' };
  }
  if (!Number.isFinite(distanceKm) || distanceKm < 10 || distanceKm > 5000) {
    return { ok: false, status: 400, error: 'Distance must be between 10 and 5000 km.' };
  }

  const baseFare = Math.max(50, Math.round(Number(input.fare || 450)));
  const rawClasses = Array.isArray(input.classes) ? input.classes : [];
  let classes: TrainClassOption[];
  if (rawClasses.length > 0) {
    const validated = validateClassList(rawClasses);
    if (!validated.ok || !validated.classes) {
      return { ok: false, status: 400, error: validated.error };
    }
    classes = validated.classes;
  } else {
    classes = [
      {
        classType: '3A',
        fare: baseFare + 520,
        availableSeats: 48,
        capacity: 64,
        availabilityCategory: 'AVL',
        availabilityLabel: 'AVL 48',
        coachPrefix: 'B1',
      },
      {
        classType: 'SL',
        fare: baseFare,
        availableSeats: 72,
        capacity: 72,
        availabilityCategory: 'AVL',
        availabilityLabel: 'AVL 72',
        coachPrefix: 'S1',
      },
    ];
  }

  const created: Train = {
    id: `tr-${Date.now()}`,
    number,
    name,
    type,
    originCode,
    destinationCode,
    departureTime,
    arrivalTime,
    durationMinutes: Math.round(durationMinutes),
    stops: 2,
    distanceKm: Math.round(distanceKm),
    daysOfOperation: daysOfOperation || 'Daily',
    status: trainStatus,
    active,
    onTimePercent: 95,
    amenities: ['Water Bottle', 'Charging Point'],
    classes,
  };

  trainsStore.unshift(created);
  schedulesStore.unshift({
    trainNumber: created.number,
    trainName: created.name,
    operatingDays: created.daysOfOperation,
    stops: [
      {
        stationCode: created.originCode,
        arrivalTime: 'Origin',
        departureTime: created.departureTime,
        haltMinutes: 0,
        distanceKm: 0,
        platform: 'Platform 1',
      },
      {
        stationCode: created.destinationCode,
        arrivalTime: created.arrivalTime,
        departureTime: 'Terminus',
        haltMinutes: 0,
        distanceKm: created.distanceKm,
        platform: 'Platform 2',
      },
    ],
    updatedAt: new Date().toISOString(),
  });

  appendAuditLog(
    actor,
    'TRAIN_CREATED',
    'train',
    created.number,
    `Added train ${created.number} (${created.name}) on ${created.originCode} → ${created.destinationCode}.`
  );
  persistDatabase();
  return { ok: true, status: 201, train: created };
}

export function adminUpdateTrain(
  actor: VerifiedSessionUser,
  trainId: string,
  input: Record<string, unknown>
): { ok: boolean; status: number; error?: string; train?: Train } {
  const idx = trainsStore.findIndex((t) => t.id === trainId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Train record not found.' };
  }
  const current = trainsStore[idx];
  const name = typeof input.name === 'string' ? input.name.trim() : current.name;
  const type = (typeof input.type === 'string' ? input.type : current.type) as TrainType;
  const trainStatus = (
    typeof input.status === 'string' ? input.status : current.status
  ) as TrainStatus;
  const daysOfOperation =
    typeof input.daysOfOperation === 'string'
      ? input.daysOfOperation.trim()
      : current.daysOfOperation;
  const active = typeof input.active === 'boolean' ? input.active : current.active !== false;
  const originCode =
    typeof input.originCode === 'string'
      ? input.originCode.trim().toUpperCase()
      : current.originCode;
  const destinationCode =
    typeof input.destinationCode === 'string'
      ? input.destinationCode.trim().toUpperCase()
      : current.destinationCode;
  const departureTime =
    typeof input.departureTime === 'string' ? input.departureTime.trim() : current.departureTime;
  const arrivalTime =
    typeof input.arrivalTime === 'string' ? input.arrivalTime.trim() : current.arrivalTime;
  const durationMinutes =
    input.durationMinutes !== undefined ? Number(input.durationMinutes) : current.durationMinutes;
  const distanceKm =
    input.distanceKm !== undefined ? Number(input.distanceKm) : current.distanceKm;

  if (name.length < 3 || name.length > 80) {
    return { ok: false, status: 400, error: 'Train name must be 3–80 characters.' };
  }
  if (!VALID_TRAIN_TYPES.has(type)) {
    return { ok: false, status: 400, error: 'Invalid train type.' };
  }
  if (!VALID_TRAIN_STATUSES.has(trainStatus)) {
    return { ok: false, status: 400, error: 'Invalid train status.' };
  }
  if (originCode === destinationCode) {
    return { ok: false, status: 400, error: 'Source and destination must differ.' };
  }
  if (
    !stationsStore.some((s) => s.code === originCode) ||
    !stationsStore.some((s) => s.code === destinationCode)
  ) {
    return { ok: false, status: 400, error: 'Source and destination must be registered stations.' };
  }
  if (!HHMM_REGEX.test(departureTime) || !HHMM_REGEX.test(arrivalTime)) {
    return { ok: false, status: 400, error: 'Times must follow HH:MM (24h IST).' };
  }
  if (!Number.isFinite(durationMinutes) || durationMinutes < 15 || durationMinutes > 4000) {
    return { ok: false, status: 400, error: 'Duration must be between 15 and 4000 minutes.' };
  }

  const updated: Train = {
    ...current,
    name,
    type,
    status: trainStatus,
    active,
    originCode,
    destinationCode,
    departureTime,
    arrivalTime,
    durationMinutes: Math.round(durationMinutes),
    distanceKm: Math.max(10, Math.round(distanceKm)),
    daysOfOperation: daysOfOperation || 'Daily',
  };
  trainsStore[idx] = updated;

  // Keep schedule metadata aligned
  const sched = schedulesStore.find((s) => s.trainNumber === updated.number);
  if (sched) {
    sched.trainName = updated.name;
    sched.operatingDays = updated.daysOfOperation;
    sched.updatedAt = new Date().toISOString();
  }

  appendAuditLog(
    actor,
    'TRAIN_UPDATED',
    'train',
    updated.number,
    `Updated train ${updated.number} (${updated.name}): status=${updated.status}, active=${updated.active}, days=${updated.daysOfOperation}.`
  );
  persistDatabase();
  return { ok: true, status: 200, train: updated };
}

export function adminDeleteTrain(
  actor: VerifiedSessionUser,
  trainId: string
): { ok: boolean; status: number; error?: string; errorCode?: string } {
  const idx = trainsStore.findIndex((t) => t.id === trainId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Train record not found.', errorCode: 'NOT_FOUND' };
  }
  const train = trainsStore[idx];
  const dependentBookings = bookingsStore.filter(
    (b) =>
      b.trainId === train.id ||
      b.trainNumber === train.number ||
      Boolean(b.legs?.some((l) => l.trainNumber === train.number))
  );
  if (dependentBookings.length > 0) {
    return {
      ok: false,
      status: 409,
      errorCode: 'DEPENDENCY_CONFLICT',
      error: `Cannot delete train ${train.number}: ${dependentBookings.length} existing booking(s) reference this service. Mark it Inactive or Maintenance instead to protect passenger records.`,
    };
  }

  trainsStore.splice(idx, 1);
  const schedIdx = schedulesStore.findIndex((s) => s.trainNumber === train.number);
  if (schedIdx !== -1) schedulesStore.splice(schedIdx, 1);

  appendAuditLog(
    actor,
    'TRAIN_DELETED',
    'train',
    train.number,
    `Deleted train ${train.number} (${train.name}) with zero booking dependencies.`
  );
  persistDatabase();
  return { ok: true, status: 200 };
}

function validateClassList(
  rawClasses: unknown[]
): { ok: boolean; error?: string; classes?: TrainClassOption[] } {
  const seen = new Set<TravelClass>();
  const classes: TrainClassOption[] = [];
  for (const item of rawClasses) {
    const obj = item as Record<string, unknown>;
    const classType = String(obj.classType || '') as TravelClass;
    if (!VALID_CLASSES.has(classType)) {
      return { ok: false, error: `Unsupported travel class: ${classType}.` };
    }
    if (seen.has(classType)) {
      return { ok: false, error: `Duplicate class ${classType} in coach configuration.` };
    }
    seen.add(classType);

    const fare = Number(obj.fare);
    const availableSeats = Number(obj.availableSeats);
    const capacity = Number(obj.capacity ?? Math.max(availableSeats, 24));
    const coachPrefix = String(obj.coachPrefix || classType)
      .trim()
      .toUpperCase()
      .slice(0, 6);

    if (!Number.isFinite(fare) || fare < 10 || fare > 50000) {
      return { ok: false, error: `Invalid fare for ${classType}. Must be between ₹10 and ₹50,000.` };
    }
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 2000) {
      return { ok: false, error: `Invalid coach capacity for ${classType}. Must be 1–2000 seats.` };
    }
    if (!Number.isInteger(availableSeats) || availableSeats < 0) {
      return { ok: false, error: `Available seats for ${classType} cannot be negative.` };
    }
    if (availableSeats > capacity) {
      return {
        ok: false,
        error: `Available seats (${availableSeats}) for ${classType} cannot exceed coach capacity (${capacity}).`,
      };
    }

    const availabilityCategory =
      availableSeats >= 12 ? 'AVL' : availableSeats > 0 ? 'RAC' : 'WL';
    const availabilityLabel =
      availableSeats >= 12
        ? `AVL ${availableSeats}`
        : availableSeats > 0
        ? `RAC ${availableSeats}`
        : 'WL 4';

    classes.push({
      classType,
      fare: Math.round(fare),
      availableSeats,
      capacity,
      availabilityCategory,
      availabilityLabel,
      coachPrefix: coachPrefix || classType,
    });
  }
  return { ok: true, classes };
}

export function adminUpdateCoachInventory(
  actor: VerifiedSessionUser,
  trainId: string,
  rawClasses: unknown
): { ok: boolean; status: number; error?: string; train?: Train } {
  const idx = trainsStore.findIndex((t) => t.id === trainId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Train not found.' };
  }
  if (!Array.isArray(rawClasses) || rawClasses.length === 0) {
    return { ok: false, status: 400, error: 'At least one travel class must be enabled.' };
  }

  const validated = validateClassList(rawClasses);
  if (!validated.ok || !validated.classes) {
    return { ok: false, status: 400, error: validated.error };
  }

  const current = trainsStore[idx];
  const updated: Train = { ...current, classes: validated.classes };
  trainsStore[idx] = updated;

  const summary = validated.classes
    .map((c) => `${c.classType}: ${c.availableSeats}/${c.capacity} (₹${c.fare})`)
    .join(', ');
  appendAuditLog(
    actor,
    'COACHES_UPDATED',
    'coach',
    updated.number,
    `Updated coach/seat inventory for ${updated.number}: ${summary}.`
  );
  persistDatabase();
  return { ok: true, status: 200, train: updated };
}

export function adminCreateStation(
  actor: VerifiedSessionUser,
  input: Record<string, unknown>
): { ok: boolean; status: number; error?: string; station?: Station } {
  const code = String(input.code || '')
    .trim()
    .toUpperCase();
  const name = String(input.name || '').trim();
  const city = String(input.city || '').trim();
  const state = String(input.state || '').trim();
  const region = String(input.region || 'Indian Railways').trim();
  const platforms = Number(input.platforms);
  const dailyDepartures = Number(input.dailyDepartures ?? 20);
  const status = input.status === 'Upgrading' ? 'Upgrading' : 'Operational';

  if (!/^[A-Z]{2,5}$/.test(code)) {
    return { ok: false, status: 400, error: 'Station code must be 2–5 uppercase letters.' };
  }
  if (stationsStore.some((s) => s.code.toUpperCase() === code)) {
    return { ok: false, status: 409, error: `Station code ${code} already exists.` };
  }
  if (name.length < 3 || city.length < 2) {
    return { ok: false, status: 400, error: 'Station name and city are required.' };
  }
  if (!Number.isInteger(platforms) || platforms < 1 || platforms > 40) {
    return { ok: false, status: 400, error: 'Platforms must be an integer between 1 and 40.' };
  }
  if (!Number.isInteger(dailyDepartures) || dailyDepartures < 0 || dailyDepartures > 2000) {
    return { ok: false, status: 400, error: 'Daily departures must be 0–2000.' };
  }

  const created: Station = {
    id: `st-${code.toLowerCase()}-${Date.now()}`,
    code,
    name,
    city,
    state: state || undefined,
    region: region || 'Indian Railways',
    platforms,
    dailyDepartures,
    status,
  };
  stationsStore.unshift(created);

  appendAuditLog(
    actor,
    'STATION_CREATED',
    'station',
    created.code,
    `Added station ${created.name} (${created.code}), ${created.city}${created.state ? `, ${created.state}` : ''}.`
  );
  persistDatabase();
  return { ok: true, status: 201, station: created };
}

export function adminUpdateStation(
  actor: VerifiedSessionUser,
  stationId: string,
  input: Record<string, unknown>
): { ok: boolean; status: number; error?: string; station?: Station } {
  const idx = stationsStore.findIndex((s) => s.id === stationId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Station not found.' };
  }
  const current = stationsStore[idx];
  const name = typeof input.name === 'string' ? input.name.trim() : current.name;
  const city = typeof input.city === 'string' ? input.city.trim() : current.city;
  const state = typeof input.state === 'string' ? input.state.trim() : current.state;
  const region = typeof input.region === 'string' ? input.region.trim() : current.region;
  const platforms = input.platforms !== undefined ? Number(input.platforms) : current.platforms;
  const dailyDepartures =
    input.dailyDepartures !== undefined ? Number(input.dailyDepartures) : current.dailyDepartures;
  const status =
    input.status === 'Upgrading'
      ? 'Upgrading'
      : input.status === 'Operational'
      ? 'Operational'
      : current.status;

  if (name.length < 3 || city.length < 2) {
    return { ok: false, status: 400, error: 'Station name and city are required.' };
  }
  if (!Number.isInteger(platforms) || platforms < 1 || platforms > 40) {
    return { ok: false, status: 400, error: 'Platforms must be an integer between 1 and 40.' };
  }
  if (!Number.isInteger(dailyDepartures) || dailyDepartures < 0 || dailyDepartures > 2000) {
    return { ok: false, status: 400, error: 'Daily departures must be 0–2000.' };
  }

  const updated: Station = {
    ...current,
    name,
    city,
    state: state || undefined,
    region: region || current.region,
    platforms,
    dailyDepartures,
    status,
  };
  stationsStore[idx] = updated;

  appendAuditLog(
    actor,
    'STATION_UPDATED',
    'station',
    updated.code,
    `Updated station ${updated.name} (${updated.code}): platforms=${updated.platforms}, status=${updated.status}.`
  );
  persistDatabase();
  return { ok: true, status: 200, station: updated };
}

export function adminDeleteStation(
  actor: VerifiedSessionUser,
  stationId: string
): { ok: boolean; status: number; error?: string; errorCode?: string } {
  const idx = stationsStore.findIndex((s) => s.id === stationId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Station not found.', errorCode: 'NOT_FOUND' };
  }
  const st = stationsStore[idx];
  const trainDeps = trainsStore.filter(
    (t) => t.originCode === st.code || t.destinationCode === st.code
  );
  const bookingDeps = bookingsStore.filter(
    (b) =>
      b.originCode === st.code ||
      b.destinationCode === st.code ||
      b.boardingStationCode === st.code
  );
  if (trainDeps.length > 0 || bookingDeps.length > 0) {
    return {
      ok: false,
      status: 409,
      errorCode: 'DEPENDENCY_CONFLICT',
      error: `Cannot remove ${st.code}: referenced by ${trainDeps.length} train(s) and ${bookingDeps.length} booking(s). Set status to Upgrading instead.`,
    };
  }

  stationsStore.splice(idx, 1);
  appendAuditLog(
    actor,
    'STATION_DELETED',
    'station',
    st.code,
    `Removed station ${st.name} (${st.code}) with zero dependencies.`
  );
  persistDatabase();
  return { ok: true, status: 200 };
}

export function adminUpdateSchedule(
  actor: VerifiedSessionUser,
  trainNumber: string,
  input: Record<string, unknown>
): { ok: boolean; status: number; error?: string; schedule?: ManagedTrainSchedule; train?: Train } {
  const key = trainNumber.trim().toUpperCase();
  const trainIdx = trainsStore.findIndex((t) => t.number.toUpperCase() === key);
  if (trainIdx === -1) {
    return { ok: false, status: 404, error: `Train ${key} not found.` };
  }
  const operatingDays = String(input.operatingDays || '').trim();
  const rawStops = input.stops;
  if (!operatingDays) {
    return { ok: false, status: 400, error: 'Operating days are required (e.g., Daily, Mon/Wed/Fri).' };
  }
  if (!Array.isArray(rawStops) || rawStops.length < 2) {
    return { ok: false, status: 400, error: 'A route schedule must contain at least 2 stations (origin and destination).' };
  }

  const seenStations = new Set<string>();
  const stops: ManagedRouteStop[] = [];
  for (let i = 0; i < rawStops.length; i++) {
    const s = rawStops[i] as Record<string, unknown>;
    const code = String(s.stationCode || '')
      .trim()
      .toUpperCase();
    if (!code || !/^[A-Z]{2,5}$/.test(code)) {
      return { ok: false, status: 400, error: `Stop ${i + 1}: invalid station code "${code}".` };
    }
    if (seenStations.has(code)) {
      return { ok: false, status: 400, error: `Duplicate station ${code} in route sequence.` };
    }
    seenStations.add(code);

    const isFirst = i === 0;
    const isLast = i === rawStops.length - 1;
    const arrivalTime = isFirst ? 'Origin' : String(s.arrivalTime || '').trim();
    const departureTime = isLast ? 'Terminus' : String(s.departureTime || '').trim();
    const haltMinutes = Number(s.haltMinutes ?? (isFirst || isLast ? 0 : 5));
    const distanceKm = Number(s.distanceKm ?? i * 80);
    const platform = String(s.platform || 'Platform 1').trim();

    if (!isFirst && !HHMM_REGEX.test(arrivalTime)) {
      return { ok: false, status: 400, error: `Stop ${i + 1} (${code}): arrival time must be HH:MM (24h IST).` };
    }
    if (!isLast && !HHMM_REGEX.test(departureTime)) {
      return { ok: false, status: 400, error: `Stop ${i + 1} (${code}): departure time must be HH:MM (24h IST).` };
    }
    if (!Number.isInteger(haltMinutes) || haltMinutes < 0 || haltMinutes > 180) {
      return { ok: false, status: 400, error: `Stop ${i + 1} (${code}): halt duration must be 0–180 minutes.` };
    }
    if (!Number.isFinite(distanceKm) || distanceKm < 0 || distanceKm > 6000) {
      return { ok: false, status: 400, error: `Stop ${i + 1} (${code}): invalid distance.` };
    }
    if (i > 0 && distanceKm <= stops[i - 1].distanceKm) {
      return {
        ok: false,
        status: 400,
        error: `Stop ${i + 1} (${code}): distance must be greater than previous station (${stops[i - 1].distanceKm} km).`,
      };
    }

    stops.push({
      stationCode: code,
      arrivalTime,
      departureTime,
      haltMinutes,
      distanceKm: Math.round(distanceKm),
      platform: platform || 'Platform 1',
    });
  }

  // Compute total duration across stops (handling overnight wrap)
  let totalMinutes = 0;
  for (let i = 1; i < stops.length; i++) {
    const prevDep = parseTimeToMins(stops[i - 1].departureTime);
    const curArr = parseTimeToMins(stops[i].arrivalTime);
    let leg = curArr - prevDep;
    if (leg < 0) leg += 24 * 60;
    totalMinutes += leg + (i < stops.length - 1 ? stops[i].haltMinutes : 0);
  }
  totalMinutes = Math.max(20, totalMinutes);

  const schedule: ManagedTrainSchedule = {
    trainNumber: trainsStore[trainIdx].number,
    trainName: trainsStore[trainIdx].name,
    operatingDays,
    stops,
    updatedAt: new Date().toISOString(),
  };
  const existingIdx = schedulesStore.findIndex((s) => s.trainNumber === key);
  if (existingIdx !== -1) {
    schedulesStore[existingIdx] = schedule;
  } else {
    schedulesStore.push(schedule);
  }

  // Synchronize train header with managed schedule so passenger & connecting search reflect updates
  const first = stops[0];
  const last = stops[stops.length - 1];
  const updatedTrain: Train = {
    ...trainsStore[trainIdx],
    originCode: first.stationCode,
    destinationCode: last.stationCode,
    departureTime: first.departureTime,
    arrivalTime: last.arrivalTime,
    stops: stops.length,
    distanceKm: last.distanceKm,
    durationMinutes: totalMinutes,
    daysOfOperation: operatingDays,
  };
  trainsStore[trainIdx] = updatedTrain;

  appendAuditLog(
    actor,
    'SCHEDULE_UPDATED',
    'schedule',
    updatedTrain.number,
    `Updated route for ${updatedTrain.number}: ${stops.map((s) => s.stationCode).join(' → ')} (${operatingDays}).`
  );
  persistDatabase();
  return { ok: true, status: 200, schedule, train: updatedTrain };
}

export function adminGetPassengers(searchQuery?: string): AdminPassengerSummary[] {
  const q = (searchQuery || '').trim().toLowerCase();
  return usersStore
    .map((u) => {
      const userBookings = bookingsStore.filter((b) => b.userId === u.id);
      const activeBookingsCount = userBookings.filter(
        (b) => b.status === 'Confirmed' || b.status === 'RAC' || b.status === 'Waitlisted'
      ).length;
      // Strict safe projection: NEVER expose passwords or sensitive auth data
      return {
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        role: u.role,
        memberSince: u.memberSince,
        phone: u.phone,
        preferredClass: u.preferredClass,
        bookingsCount: userBookings.length,
        activeBookingsCount,
      };
    })
    .filter((p) => {
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
}

export function adminGetBookings(params?: {
  search?: string;
  status?: BookingStatus | 'All';
}): PassengerBooking[] {
  const q = (params?.search || '').trim().toLowerCase();
  const statusFilter = params?.status && params.status !== 'All' ? params.status : null;
  return bookingsStore
    .filter((b) => {
      if (statusFilter && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.pnr.toLowerCase().includes(q) ||
        b.passengerName.toLowerCase().includes(q) ||
        b.passengerEmail.toLowerCase().includes(q) ||
        b.trainNumber.toLowerCase().includes(q) ||
        b.trainName.toLowerCase().includes(q)
      );
    })
    .map(hydrateBooking);
}

export function adminUpdateBookingStatus(
  actor: VerifiedSessionUser,
  bookingId: string,
  nextStatus: unknown
): { ok: boolean; status: number; error?: string; booking?: PassengerBooking } {
  const idx = bookingsStore.findIndex((b) => b.id === bookingId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Booking not found.' };
  }
  const statusVal = String(nextStatus || '') as BookingStatus;
  if (!VALID_BOOKING_STATUSES.has(statusVal)) {
    return { ok: false, status: 400, error: 'Invalid booking status.' };
  }
  const prev = bookingsStore[idx];
  const updated = hydrateBooking({ ...prev, status: statusVal });
  bookingsStore[idx] = updated;

  appendAuditLog(
    actor,
    'BOOKING_STATUS_UPDATED',
    'booking',
    updated.pnr,
    `Changed booking PNR ${updated.pnr} status from ${prev.status} to ${statusVal}.`
  );
  persistDatabase();
  return { ok: true, status: 200, booking: updated };
}

export function adminGetAllCancellations(): PersistedCancellationEntry[] {
  return cancellationsStore;
}
