import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INITIAL_STATIONS } from '../src/data/seedData.ts';
import type {
  ConnectionRiskLevel,
  DataReliabilityStatus,
  DelayProviderKind,
  InterchangeConnectionAnalysis,
  JourneyLegTiming,
  JourneyRescueBookingSummary,
  JourneyRescueEvaluation,
  PassengerBooking,
  RescueScenarioId,
  StationTransferRequirement,
  TrainRunningUpdate,
} from '../src/types/railway.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TRANSFER_RULES_FILE = path.resolve(__dirname, 'data', 'smartrail-transfer-rules.json');

export const IST_TIMEZONE_LABEL = 'IST (UTC+05:30)' as const;
export const DEFAULT_MIN_TRANSFER_MINUTES = 30;
export const MAX_UPDATE_AGE_MS = 15 * 60 * 1000; // 15 minutes freshness gate
export const SAFE_BUFFER_THRESHOLD_MINUTES = 25;
export const AT_RISK_BUFFER_THRESHOLD_MINUTES = 10;

export const PASSENGER_PROTECTION_NOTICE =
  'SmartRail never modifies, cancels, or rebooks your ticket automatically, and cannot guarantee a connecting train will wait. Always confirm platform announcements and station staff guidance before changing trains.';

export const DEMO_RESCUE_DISCLAIMER =
  'Demonstration Mode: No authorised live Indian Railway running-status API is connected. Delay figures and scenarios shown here are predefined simulated inputs stored on the SmartRail backend and are never mixed with verified live data.';

export const VALID_RESCUE_SCENARIOS: ReadonlySet<RescueScenarioId> = new Set([
  'booking_default',
  'on_time',
  'delay_15',
  'delay_40',
  'insufficient_transfer',
  'missed',
  'stale_or_missing',
]);

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const DEFAULT_STATION_TRANSFER_MINUTES: Record<
  string,
  { minTransferMinutes: number; platformGuidance: string }
> = {
  SBC: {
    minTransferMinutes: 30,
    platformGuidance: 'Allow extra time for foot-over-bridge transfers between Platforms 1–4 and 6–10.',
  },
  YPR: {
    minTransferMinutes: 30,
    platformGuidance: 'Use the main concourse subway when switching between East and West wings.',
  },
  MAS: {
    minTransferMinutes: 35,
    platformGuidance: 'Large terminal junction; allow 35 minutes for end-platform walks and baggage.',
  },
  MYS: {
    minTransferMinutes: 20,
    platformGuidance: 'Compact junction layout; 20 minutes is normally sufficient between platforms.',
  },
  HYB: {
    minTransferMinutes: 30,
    platformGuidance: 'Check platform coach position boards before crossing the central FOB.',
  },
  NDLS: {
    minTransferMinutes: 45,
    platformGuidance: 'Major 16-platform terminal; allow 45 minutes including concourse transfers.',
  },
  CSMT: {
    minTransferMinutes: 45,
    platformGuidance: 'Allow 45 minutes when transferring between suburban/mainline wings and Platform 18.',
  },
  HWH: {
    minTransferMinutes: 45,
    platformGuidance: 'Large Old/New complex terminal; allow 45 minutes between distant complexes.',
  },
  ERS: {
    minTransferMinutes: 25,
    platformGuidance: 'Moderate junction; use the elevator FOB for heavy luggage.',
  },
  PUNE: {
    minTransferMinutes: 25,
    platformGuidance: 'Check platform indicator boards for arriving and connecting coaches.',
  },
};

function loadPersistedTransferOverrides(): Record<string, number> {
  try {
    if (!fs.existsSync(TRANSFER_RULES_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(TRANSFER_RULES_FILE, 'utf8')) as Record<
      string,
      unknown
    >;
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed || {})) {
      const code = k.trim().toUpperCase();
      const mins = Number(v);
      if (/^[A-Z]{2,5}$/.test(code) && Number.isInteger(mins) && mins >= 5 && mins <= 180) {
        clean[code] = mins;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

const transferOverrides: Record<string, number> = loadPersistedTransferOverrides();

function persistTransferOverrides(): void {
  try {
    const dir = path.dirname(TRANSFER_RULES_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${TRANSFER_RULES_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(transferOverrides, null, 2), 'utf8');
    fs.renameSync(tmp, TRANSFER_RULES_FILE);
  } catch (err) {
    console.error('Failed to persist station transfer rules:', err);
  }
}

function getStationNameMap(stations?: { code: string; name: string }[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const s of INITIAL_STATIONS) {
    map.set(s.code.toUpperCase(), s.name);
  }
  if (stations) {
    for (const s of stations) {
      map.set(s.code.toUpperCase(), s.name);
    }
  }
  return map;
}

export function getStationTransferRequirements(
  stationCode?: string,
  stations?: { code: string; name: string }[]
): StationTransferRequirement[] {
  const names = getStationNameMap(stations);
  if (stationCode) {
    const code = stationCode.trim().toUpperCase();
    const def = DEFAULT_STATION_TRANSFER_MINUTES[code];
    const override = transferOverrides[code];
    return [
      {
        stationCode: code,
        stationName: names.get(code) || code,
        minTransferMinutes:
          override ?? def?.minTransferMinutes ?? DEFAULT_MIN_TRANSFER_MINUTES,
        platformGuidance:
          def?.platformGuidance ||
          'Standard junction transfer buffer of 30 minutes applied. Verify platform signage on arrival.',
        isDefault: override === undefined && !def,
      },
    ];
  }

  const allCodes = new Set<string>([
    ...Object.keys(DEFAULT_STATION_TRANSFER_MINUTES),
    ...Object.keys(transferOverrides),
    ...Array.from(names.keys()),
  ]);

  return Array.from(allCodes)
    .sort()
    .map((code) => {
      const def = DEFAULT_STATION_TRANSFER_MINUTES[code];
      const override = transferOverrides[code];
      return {
        stationCode: code,
        stationName: names.get(code) || code,
        minTransferMinutes:
          override ?? def?.minTransferMinutes ?? DEFAULT_MIN_TRANSFER_MINUTES,
        platformGuidance:
          def?.platformGuidance ||
          'Standard junction transfer buffer of 30 minutes applied. Verify platform signage on arrival.',
        isDefault: override === undefined && !def,
      };
    });
}

export function setStationTransferRequirement(
  stationCode: string,
  minTransferMinutes: unknown
): { ok: boolean; error?: string; requirement?: StationTransferRequirement } {
  const code = stationCode.trim().toUpperCase();
  if (!/^[A-Z]{2,5}$/.test(code)) {
    return { ok: false, error: 'Invalid station code.' };
  }
  const mins = Number(minTransferMinutes);
  if (!Number.isInteger(mins) || mins < 5 || mins > 180) {
    return {
      ok: false,
      error: 'Minimum transfer time must be a whole number between 5 and 180 minutes.',
    };
  }
  transferOverrides[code] = mins;
  persistTransferOverrides();
  return { ok: true, requirement: getStationTransferRequirements(code)[0] };
}

/* -------------------------------------------------------------------------- */
/*  IST (UTC+05:30) Deterministic Timestamp Helpers                           */
/* -------------------------------------------------------------------------- */

export function parseIstDateTimeToEpochMs(dateIso: string, hhmm: string): number | null {
  if (!ISO_DATE_RE.test(dateIso) || !HHMM_RE.test(hhmm)) return null;
  const parsed = Date.parse(`${dateIso}T${hhmm}:00+05:30`);
  if (!Number.isFinite(parsed)) return null;
  return parsed;
}

export function formatEpochMsToIst(epochMs: number): { dateIso: string; timeHHMM: string } {
  // Shift by +05:30 so UTC getters represent exact IST wall clock regardless of host timezone
  const shifted = new Date(epochMs + 330 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  const h = String(shifted.getUTCHours()).padStart(2, '0');
  const mi = String(shifted.getUTCMinutes()).padStart(2, '0');
  return {
    dateIso: `${y}-${mo}-${d}`,
    timeHHMM: `${h}:${mi}`,
  };
}

function addDaysIso(dateIso: string, days: number): string {
  const base = parseIstDateTimeToEpochMs(dateIso, '12:00');
  if (base === null) return dateIso;
  return formatEpochMsToIst(base + days * 24 * 60 * 60 * 1000).dateIso;
}

/* -------------------------------------------------------------------------- */
/*  Core Deterministic Calculations                                           */
/* -------------------------------------------------------------------------- */

export interface TransferBufferResult {
  availableInterchangeMinutes: number | null;
  connectionBufferMinutes: number | null;
}

/**
 * Deterministic formula:
 * Connection Buffer = Connecting Train Departure Time
 *                   - Expected Incoming Train Arrival Time
 *                   - Required Transfer Time
 */
export function calculateTransferBuffer(params: {
  expectedIncomingArrivalMs: number | null;
  outgoingDepartureMs: number | null;
  requiredTransferMinutes: number;
}): TransferBufferResult {
  const { expectedIncomingArrivalMs, outgoingDepartureMs, requiredTransferMinutes } = params;
  if (
    expectedIncomingArrivalMs === null ||
    outgoingDepartureMs === null ||
    !Number.isFinite(expectedIncomingArrivalMs) ||
    !Number.isFinite(outgoingDepartureMs) ||
    !Number.isFinite(requiredTransferMinutes) ||
    requiredTransferMinutes < 0
  ) {
    return { availableInterchangeMinutes: null, connectionBufferMinutes: null };
  }

  const availableInterchangeMinutes = Math.round(
    (outgoingDepartureMs - expectedIncomingArrivalMs) / 60000
  );
  const connectionBufferMinutes = availableInterchangeMinutes - Math.round(requiredTransferMinutes);
  return { availableInterchangeMinutes, connectionBufferMinutes };
}

export function calculateConnectionRisk(params: {
  availableInterchangeMinutes: number | null;
  requiredTransferMinutes: number;
  connectionBufferMinutes: number | null;
  reliability: DataReliabilityStatus;
  scheduleValid: boolean;
}): { riskLevel: ConnectionRiskLevel; reason: string; guidance: string } {
  if (!params.scheduleValid) {
    return {
      riskLevel: 'Unknown',
      reason: 'Train schedule timestamps are missing or invalid for this connection.',
      guidance: 'Check official railway enquiry or station display boards before travelling.',
    };
  }
  if (
    params.reliability === 'unavailable' ||
    params.reliability === 'stale' ||
    params.reliability === 'invalid' ||
    params.availableInterchangeMinutes === null ||
    params.connectionBufferMinutes === null
  ) {
    return {
      riskLevel: 'Unknown',
      reason:
        params.reliability === 'stale'
          ? 'The latest delay report is stale and was rejected to prevent unreliable advice.'
          : params.reliability === 'invalid'
          ? 'The delay report failed validation and could not be used.'
          : 'No reliable arrival or delay information is currently available for the incoming train.',
      guidance:
        'Check platform announcements and station staff for current running status. SmartRail cannot guarantee this connection.',
    };
  }

  if (params.availableInterchangeMinutes < 0) {
    return {
      riskLevel: 'Missed',
      reason: `Expected incoming arrival is ${Math.abs(
        params.availableInterchangeMinutes
      )} min after the connecting train's scheduled departure.`,
      guidance:
        'This connection is projected to be missed. Do not assume the connecting train will wait. Consult the station enquiry desk to review alternative departures.',
    };
  }

  if (params.connectionBufferMinutes < AT_RISK_BUFFER_THRESHOLD_MINUTES) {
    const deficitNote =
      params.connectionBufferMinutes < 0
        ? `Available transfer time (${params.availableInterchangeMinutes} min) is ${Math.abs(
            params.connectionBufferMinutes
          )} min below the required ${params.requiredTransferMinutes} min transfer.`
        : `Only ${params.connectionBufferMinutes} min buffer remains above the required ${params.requiredTransferMinutes} min transfer.`;
    return {
      riskLevel: 'Critical',
      reason: `${deficitNote} This connection may be missed.`,
      guidance:
        'Keep luggage ready before arrival and confirm the connecting platform immediately. Consider reviewing later trains as a backup—SmartRail does not rebook automatically.',
    };
  }

  if (params.connectionBufferMinutes < SAFE_BUFFER_THRESHOLD_MINUTES) {
    return {
      riskLevel: 'At Risk',
      reason: `Limited transfer buffer of ${params.connectionBufferMinutes} min remains beyond the required ${params.requiredTransferMinutes} min transfer.`,
      guidance:
        'Proceed directly to your connecting platform upon arrival and monitor delay updates closely. SmartRail cannot guarantee the connecting train will hold.',
    };
  }

  return {
    riskLevel: 'Safe',
    reason: `Sufficient transfer buffer of ${params.connectionBufferMinutes} min remains beyond the required ${params.requiredTransferMinutes} min transfer.`,
    guidance:
      'Connection currently meets the station minimum transfer requirement. Still verify platform announcements on arrival.',
  };
}

/* -------------------------------------------------------------------------- */
/*  Data Provider Abstraction (External Verified vs Demonstration Mode)       */
/* -------------------------------------------------------------------------- */

function isSafeExternalProviderUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isLiveDelayProviderConfigured(): boolean {
  const url = process.env.RAIL_LIVE_STATUS_PROVIDER_URL || '';
  const key = process.env.RAIL_LIVE_STATUS_API_KEY || '';
  return Boolean(url && key && isSafeExternalProviderUrl(url));
}

export function validateIncomingUpdate(
  raw: {
    trainNumber: string;
    delayMinutes: unknown;
    observedAt: unknown;
    source: string;
    providerKind: DelayProviderKind;
    verified: boolean;
  },
  referenceNowMs: number
): TrainRunningUpdate {
  const trainNumber = String(raw.trainNumber || '').trim().toUpperCase();
  const delay = Number(raw.delayMinutes);
  const obsStr = typeof raw.observedAt === 'string' ? raw.observedAt : '';
  const obsMs = Date.parse(obsStr);

  if (
    raw.delayMinutes === null ||
    raw.delayMinutes === undefined ||
    !Number.isFinite(delay) ||
    !Number.isInteger(Math.round(delay)) ||
    delay < -120 ||
    delay > 1440
  ) {
    return {
      trainNumber,
      delayMinutes: null,
      source: raw.source,
      providerKind: raw.providerKind,
      verified: false,
      observedAt: null,
      lastUpdatedAt: null,
      reliability: 'invalid',
      staleReason: 'Delay value is missing or outside valid range (-120 to +1440 min).',
    };
  }

  if (!obsStr || !Number.isFinite(obsMs)) {
    return {
      trainNumber,
      delayMinutes: null,
      source: raw.source,
      providerKind: raw.providerKind,
      verified: false,
      observedAt: null,
      lastUpdatedAt: null,
      reliability: 'invalid',
      staleReason: 'Update timestamp is missing or malformed.',
    };
  }

  const ageMs = referenceNowMs - obsMs;
  if (ageMs > MAX_UPDATE_AGE_MS) {
    return {
      trainNumber,
      delayMinutes: null,
      source: raw.source,
      providerKind: raw.providerKind,
      verified: false,
      observedAt: new Date(obsMs).toISOString(),
      lastUpdatedAt: new Date(obsMs).toISOString(),
      reliability: 'stale',
      staleReason: `Update is ${Math.round(ageMs / 60000)} min old (exceeds 15-minute freshness limit).`,
    };
  }

  if (ageMs < -2 * 60 * 1000) {
    return {
      trainNumber,
      delayMinutes: null,
      source: raw.source,
      providerKind: raw.providerKind,
      verified: false,
      observedAt: new Date(obsMs).toISOString(),
      lastUpdatedAt: new Date(obsMs).toISOString(),
      reliability: 'invalid',
      staleReason: 'Update timestamp is in the future and was rejected.',
    };
  }

  return {
    trainNumber,
    delayMinutes: Math.round(delay),
    source: raw.source,
    providerKind: raw.providerKind,
    verified: raw.verified && raw.providerKind === 'external_verified',
    observedAt: new Date(obsMs).toISOString(),
    lastUpdatedAt: new Date(obsMs).toISOString(),
    reliability: raw.providerKind === 'external_verified' ? 'verified' : 'demonstration',
  };
}

export interface DelayProviderOptions {
  mode?: 'live' | 'demo';
  scenario?: RescueScenarioId;
  nowMs?: number;
  injectedUpdates?: Record<
    string,
    {
      delayMinutes: unknown;
      observedAt: unknown;
      source?: string;
      providerKind?: DelayProviderKind;
      verified?: boolean;
    }
  >;
}

/**
 * Provider abstraction for train running updates.
 * - Never invents real delays.
 * - Never silently mixes simulated and verified feeds.
 * - Rejects stale (>15 min) or malformed updates.
 */
export function getVerifiedTrainUpdates(
  trainNumbers: string[],
  options: DelayProviderOptions = {}
): {
  mode: 'verified_live' | 'demonstration' | 'unavailable';
  sourceLabel: string;
  liveProviderConfigured: boolean;
  updates: Record<string, TrainRunningUpdate>;
} {
  const nowMs = options.nowMs ?? Date.now();
  const liveConfigured = isLiveDelayProviderConfigured();
  const updates: Record<string, TrainRunningUpdate> = {};

  // Deterministic unit-test or external verified feed injection
  if (options.injectedUpdates) {
    let anyVerified = false;
    for (const num of trainNumbers) {
      const key = num.toUpperCase();
      const raw = options.injectedUpdates[key];
      if (!raw) {
        updates[key] = {
          trainNumber: key,
          delayMinutes: null,
          source: 'No feed record received',
          providerKind: 'unavailable',
          verified: false,
          observedAt: null,
          lastUpdatedAt: null,
          reliability: 'unavailable',
        };
      } else {
        const validated = validateIncomingUpdate(
          {
            trainNumber: key,
            delayMinutes: raw.delayMinutes,
            observedAt: raw.observedAt,
            source: raw.source || 'External Feed',
            providerKind: raw.providerKind || 'external_verified',
            verified: raw.verified ?? true,
          },
          nowMs
        );
        if (validated.verified) anyVerified = true;
        updates[key] = validated;
      }
    }
    return {
      mode: anyVerified ? 'verified_live' : 'unavailable',
      sourceLabel: anyVerified
        ? 'Verified External Running Feed'
        : 'Data Unavailable / Rejected',
      liveProviderConfigured: liveConfigured || anyVerified,
      updates,
    };
  }

  // Request for live provider when none is configured — never invent live delays
  if (options.mode === 'live' && !liveConfigured) {
    for (const num of trainNumbers) {
      const key = num.toUpperCase();
      updates[key] = {
        trainNumber: key,
        delayMinutes: null,
        source: 'No live provider configured',
        providerKind: 'unavailable',
        verified: false,
        observedAt: null,
        lastUpdatedAt: null,
        reliability: 'unavailable',
        staleReason:
          'No authorised live railway running-status API is configured on the server.',
      };
    }
    return {
      mode: 'unavailable',
      sourceLabel: 'Live Provider Not Configured',
      liveProviderConfigured: false,
      updates,
    };
  }

  // Demonstration Mode (explicit predefined test scenarios)
  const scenario: RescueScenarioId =
    options.scenario && VALID_RESCUE_SCENARIOS.has(options.scenario)
      ? options.scenario
      : 'booking_default';

  const nowIso = new Date(nowMs).toISOString();
  const staleIso = new Date(nowMs - 45 * 60 * 1000).toISOString(); // 45 min old -> rejected

  const defaultDemoDelays: Record<string, number> = {
    '12614': 15,
    '16526': 18,
    '12028': 0,
    '12007': 0,
    '12785': 12,
    '12628': 20,
  };

  trainNumbers.forEach((rawNum, idx) => {
    const key = rawNum.toUpperCase();
    if (scenario === 'stale_or_missing' && idx === 0) {
      updates[key] = validateIncomingUpdate(
        {
          trainNumber: key,
          delayMinutes: 10,
          observedAt: staleIso,
          source: 'Demonstration Mode (Stale Sample Scenario)',
          providerKind: 'demonstration',
          verified: false,
        },
        nowMs
      );
      return;
    }

    let delayMinutes = 0;
    if (scenario === 'on_time' || scenario === 'insufficient_transfer') {
      delayMinutes = 0;
    } else if (scenario === 'delay_15') {
      delayMinutes = idx === 0 ? 15 : 0;
    } else if (scenario === 'delay_40') {
      delayMinutes = idx === 0 ? 40 : 0;
    } else if (scenario === 'missed') {
      delayMinutes = idx === 0 ? 70 : 0;
    } else {
      // booking_default
      delayMinutes = defaultDemoDelays[key] ?? 0;
    }

    updates[key] = validateIncomingUpdate(
      {
        trainNumber: key,
        delayMinutes,
        observedAt: nowIso,
        source: `Demonstration Mode (Scenario: ${scenario})`,
        providerKind: 'demonstration',
        verified: false,
      },
      nowMs
    );
  });

  return {
    mode: 'demonstration',
    sourceLabel: `Demonstration Mode · Predefined Scenario (${scenario})`,
    liveProviderConfigured: liveConfigured,
    updates,
  };
}

/* -------------------------------------------------------------------------- */
/*  Journey Leg Extraction & Cross-Day Schedule Builder                       */
/* -------------------------------------------------------------------------- */

export function getJourneyLegs(
  booking: PassengerBooking,
  stations?: { code: string; name: string }[]
): {
  legs: {
    legIndex: number;
    trainNumber: string;
    trainName: string;
    originCode: string;
    originName: string;
    destinationCode: string;
    destinationName: string;
    departureDate: string;
    arrivalDate: string;
    departureEpochMs: number | null;
    arrivalEpochMs: number | null;
    scheduledDepartureTime: string;
    scheduledArrivalTime: string;
    durationMinutes: number;
    distanceKm: number;
    classType: PassengerBooking['classType'];
    coach: string;
    seats: string;
    platform: string;
    overnight: boolean;
    scheduleValid: boolean;
    scheduleError?: string;
  }[];
} {
  const names = getStationNameMap(stations);
  const rawLegs =
    booking.legs && booking.legs.length > 0
      ? booking.legs
      : [
          {
            trainId: booking.trainId,
            trainNumber: booking.trainNumber,
            trainName: booking.trainName,
            originCode: booking.originCode,
            destinationCode: booking.destinationCode,
            departureTime: booking.departureTime,
            arrivalTime: booking.arrivalTime,
            durationMinutes: 0,
            distanceKm: 0,
            classType: booking.classType,
            coach: booking.coach,
            seats: booking.seats,
            platform: booking.platform,
            farePerPassenger: booking.totalFare,
            subtotalFare: booking.totalFare,
          },
        ];

  const baseDate = ISO_DATE_RE.test(booking.journeyDate) ? booking.journeyDate : '';
  let cursorDate = baseDate;
  let prevArrivalMs: number | null = null;

  const legs = rawLegs.map((leg, idx) => {
    const depTime = String(leg.departureTime || '').trim();
    const arrTime = String(leg.arrivalTime || '').trim();
    const validDep = HHMM_RE.test(depTime);
    const validArr = HHMM_RE.test(arrTime);
    const validCodes =
      Boolean(leg.originCode) &&
      Boolean(leg.destinationCode) &&
      leg.originCode.toUpperCase() !== leg.destinationCode.toUpperCase();

    if (!baseDate || !validDep || !validArr || !validCodes) {
      return {
        legIndex: idx,
        trainNumber: leg.trainNumber,
        trainName: leg.trainName,
        originCode: leg.originCode,
        originName: names.get(leg.originCode?.toUpperCase()) || leg.originCode,
        destinationCode: leg.destinationCode,
        destinationName: names.get(leg.destinationCode?.toUpperCase()) || leg.destinationCode,
        departureDate: cursorDate || 'Invalid',
        arrivalDate: cursorDate || 'Invalid',
        departureEpochMs: null,
        arrivalEpochMs: null,
        scheduledDepartureTime: depTime,
        scheduledArrivalTime: arrTime,
        durationMinutes: leg.durationMinutes || 0,
        distanceKm: leg.distanceKm || 0,
        classType: leg.classType,
        coach: leg.coach,
        seats: leg.seats,
        platform: leg.platform,
        overnight: false,
        scheduleValid: false,
        scheduleError: !baseDate
          ? 'Booking journey date is missing or invalid.'
          : !validCodes
          ? 'Origin and destination station codes are missing or identical.'
          : 'Departure or arrival time does not match HH:MM (24h IST).',
      };
    }

    // For connecting legs, advance departure day if scheduled departure is earlier than previous arrival
    let depDate = cursorDate;
    let depMs = parseIstDateTimeToEpochMs(depDate, depTime)!;
    if (prevArrivalMs !== null && depMs < prevArrivalMs - 12 * 60 * 60 * 1000) {
      depDate = addDaysIso(depDate, 1);
      depMs = parseIstDateTimeToEpochMs(depDate, depTime)!;
    }

    // Resolve arrival date using durationMinutes if positive, else detect overnight clock rollover
    let arrMs: number;
    if (leg.durationMinutes && leg.durationMinutes > 0) {
      const estimatedArrMs = depMs + leg.durationMinutes * 60 * 1000;
      const estimatedDate = formatEpochMsToIst(estimatedArrMs).dateIso;
      arrMs = parseIstDateTimeToEpochMs(estimatedDate, arrTime)!;
      if (arrMs < depMs) {
        arrMs += 24 * 60 * 60 * 1000;
      }
    } else {
      arrMs = parseIstDateTimeToEpochMs(depDate, arrTime)!;
      if (arrMs < depMs) {
        arrMs += 24 * 60 * 60 * 1000;
      }
    }

    const arrDate = formatEpochMsToIst(arrMs).dateIso;
    const durationMinutes =
      leg.durationMinutes && leg.durationMinutes > 0
        ? leg.durationMinutes
        : Math.round((arrMs - depMs) / 60000);

    cursorDate = arrDate;
    prevArrivalMs = arrMs;

    return {
      legIndex: idx,
      trainNumber: leg.trainNumber,
      trainName: leg.trainName,
      originCode: leg.originCode.toUpperCase(),
      originName: names.get(leg.originCode.toUpperCase()) || leg.originCode,
      destinationCode: leg.destinationCode.toUpperCase(),
      destinationName: names.get(leg.destinationCode.toUpperCase()) || leg.destinationCode,
      departureDate: depDate,
      arrivalDate: arrDate,
      departureEpochMs: depMs,
      arrivalEpochMs: arrMs,
      scheduledDepartureTime: depTime,
      scheduledArrivalTime: arrTime,
      durationMinutes,
      distanceKm: leg.distanceKm || 0,
      classType: leg.classType,
      coach: leg.coach,
      seats: leg.seats,
      platform: leg.platform,
      overnight: arrDate !== depDate,
      scheduleValid: true,
    };
  });

  return { legs };
}

/* -------------------------------------------------------------------------- */
/*  Full Journey Rescue Evaluator                                             */
/* -------------------------------------------------------------------------- */

const RISK_PRIORITY: Record<ConnectionRiskLevel, number> = {
  Missed: 5,
  Critical: 4,
  'At Risk': 3,
  Unknown: 2,
  Safe: 1,
};

export function evaluateJourneyRescue(
  booking: PassengerBooking,
  options: DelayProviderOptions & {
    stations?: { code: string; name: string }[];
    transferRulesOverride?: Record<string, number>;
  } = {}
): JourneyRescueEvaluation {
  const nowMs = options.nowMs ?? Date.now();
  const scenario: RescueScenarioId =
    options.scenario && VALID_RESCUE_SCENARIOS.has(options.scenario)
      ? options.scenario
      : 'booking_default';

  const { legs: baseLegs } = getJourneyLegs(booking, options.stations);
  const feed = getVerifiedTrainUpdates(
    baseLegs.map((l) => l.trainNumber),
    {
      mode: options.mode,
      scenario,
      nowMs,
      injectedUpdates: options.injectedUpdates,
    }
  );

  // Build non-mutating leg timings enriched with delay info
  const legs: JourneyLegTiming[] = baseLegs.map((leg) => {
    const update = feed.updates[leg.trainNumber.toUpperCase()] || {
      trainNumber: leg.trainNumber,
      delayMinutes: null,
      source: 'Unavailable',
      providerKind: 'unavailable' as const,
      verified: false,
      observedAt: null,
      lastUpdatedAt: null,
      reliability: 'unavailable' as const,
    };

    const hasUsableDelay =
      leg.scheduleValid &&
      leg.arrivalEpochMs !== null &&
      update.delayMinutes !== null &&
      (update.reliability === 'verified' || update.reliability === 'demonstration');

    let expectedArrivalTime: string | null = null;
    let expectedArrivalDate: string | null = null;
    if (hasUsableDelay) {
      const expectedMs = leg.arrivalEpochMs! + update.delayMinutes! * 60 * 1000;
      const formatted = formatEpochMsToIst(expectedMs);
      expectedArrivalTime = formatted.timeHHMM;
      expectedArrivalDate = formatted.dateIso;
    }

    return {
      legIndex: leg.legIndex,
      trainNumber: leg.trainNumber,
      trainName: leg.trainName,
      originCode: leg.originCode,
      originName: leg.originName,
      destinationCode: leg.destinationCode,
      destinationName: leg.destinationName,
      departureDate: leg.departureDate,
      arrivalDate: leg.arrivalDate,
      scheduledDepartureTime: leg.scheduledDepartureTime,
      scheduledArrivalTime: leg.scheduledArrivalTime,
      expectedArrivalTime,
      expectedArrivalDate,
      delayMinutes: hasUsableDelay ? update.delayMinutes : null,
      durationMinutes: leg.durationMinutes,
      distanceKm: leg.distanceKm,
      classType: leg.classType,
      coach: leg.coach,
      seats: leg.seats,
      platform: leg.platform,
      overnight: leg.overnight,
      update: {
        ...update,
        expectedArrivalTime,
      },
      scheduleValid: leg.scheduleValid,
      scheduleError: leg.scheduleError,
    };
  });

  // Evaluate each interchange connection deterministically
  const usedRules: StationTransferRequirement[] = [];
  const connections: InterchangeConnectionAnalysis[] = [];

  for (let i = 0; i < baseLegs.length - 1; i++) {
    const incomingBase = baseLegs[i];
    const outgoingBase = baseLegs[i + 1];
    const incoming = legs[i];
    const outgoing = legs[i + 1];

    const stationCode = incoming.destinationCode;
    const rule = getStationTransferRequirements(stationCode, options.stations)[0];
    const effectiveMinTransfer =
      options.transferRulesOverride?.[stationCode] ?? rule.minTransferMinutes;
    const finalRule: StationTransferRequirement = {
      ...rule,
      minTransferMinutes: effectiveMinTransfer,
    };
    usedRules.push(finalRule);

    // Optional demonstration scenario: shorten outgoing departure to simulate insufficient scheduled transfer window
    let effectiveOutgoingDepMs = outgoingBase.departureEpochMs;
    let effectiveOutgoingDepTime = outgoing.scheduledDepartureTime;
    let effectiveOutgoingDepDate = outgoing.departureDate;

    if (
      feed.mode === 'demonstration' &&
      scenario === 'insufficient_transfer' &&
      incomingBase.arrivalEpochMs !== null &&
      i === 0
    ) {
      effectiveOutgoingDepMs = incomingBase.arrivalEpochMs + 25 * 60 * 1000;
      const fmt = formatEpochMsToIst(effectiveOutgoingDepMs);
      effectiveOutgoingDepTime = fmt.timeHHMM;
      effectiveOutgoingDepDate = fmt.dateIso;
    }

    const linkValid =
      incoming.scheduleValid &&
      outgoing.scheduleValid &&
      incoming.destinationCode === outgoing.originCode &&
      incomingBase.arrivalEpochMs !== null &&
      effectiveOutgoingDepMs !== null;

    const scheduleError = !linkValid
      ? incoming.scheduleError ||
        outgoing.scheduleError ||
        `Station mismatch between ${incoming.destinationCode} arrival and ${outgoing.originCode} departure.`
      : undefined;

    const scheduledCalc = linkValid
      ? calculateTransferBuffer({
          expectedIncomingArrivalMs: incomingBase.arrivalEpochMs,
          outgoingDepartureMs: effectiveOutgoingDepMs,
          requiredTransferMinutes: effectiveMinTransfer,
        })
      : { availableInterchangeMinutes: null, connectionBufferMinutes: null };

    const expectedIncomingMs =
      linkValid && incoming.delayMinutes !== null && incomingBase.arrivalEpochMs !== null
        ? incomingBase.arrivalEpochMs + incoming.delayMinutes * 60 * 1000
        : null;

    const expectedCalc = linkValid
      ? calculateTransferBuffer({
          expectedIncomingArrivalMs: expectedIncomingMs,
          outgoingDepartureMs: effectiveOutgoingDepMs,
          requiredTransferMinutes: effectiveMinTransfer,
        })
      : { availableInterchangeMinutes: null, connectionBufferMinutes: null };

    const risk = calculateConnectionRisk({
      availableInterchangeMinutes: expectedCalc.availableInterchangeMinutes,
      requiredTransferMinutes: effectiveMinTransfer,
      connectionBufferMinutes: expectedCalc.connectionBufferMinutes,
      reliability: incoming.update.reliability,
      scheduleValid: linkValid,
    });

    connections.push({
      index: i,
      stationCode,
      stationName: incoming.destinationName,
      incomingTrainNumber: incoming.trainNumber,
      incomingTrainName: incoming.trainName,
      outgoingTrainNumber: outgoing.trainNumber,
      outgoingTrainName: outgoing.trainName,
      scheduledIncomingArrival: incoming.scheduledArrivalTime,
      scheduledIncomingArrivalDate: incoming.arrivalDate,
      expectedIncomingArrival: incoming.expectedArrivalTime,
      expectedIncomingArrivalDate: incoming.expectedArrivalDate,
      outgoingDeparture: effectiveOutgoingDepTime,
      outgoingDepartureDate: effectiveOutgoingDepDate,
      scheduledInterchangeMinutes: scheduledCalc.availableInterchangeMinutes,
      availableInterchangeMinutes: expectedCalc.availableInterchangeMinutes,
      requiredTransferMinutes: effectiveMinTransfer,
      connectionBufferMinutes: expectedCalc.connectionBufferMinutes,
      riskLevel: risk.riskLevel,
      reason: risk.reason,
      guidance: risk.guidance,
      overnightTransfer:
        incoming.arrivalDate !== effectiveOutgoingDepDate ||
        (incoming.expectedArrivalDate !== null &&
          incoming.expectedArrivalDate !== effectiveOutgoingDepDate),
      delayMinutes: incoming.delayMinutes,
      dataSource: incoming.update.source,
      providerKind: incoming.update.providerKind,
      lastUpdatedAt: incoming.update.lastUpdatedAt,
      reliability: incoming.update.reliability,
      scheduleValid: linkValid,
      scheduleError,
    });
  }

  let overallRisk: ConnectionRiskLevel = 'Safe';
  let overallSummary = '';

  if (connections.length === 0) {
    overallRisk = legs[0]?.scheduleValid ? 'Safe' : 'Unknown';
    overallSummary =
      'Direct single-train journey — no interchange transfer risk applies. Select a connecting booking to run transfer buffer analysis.';
  } else {
    overallRisk = connections.reduce<ConnectionRiskLevel>(
      (worst, c) =>
        RISK_PRIORITY[c.riskLevel] > RISK_PRIORITY[worst] ? c.riskLevel : worst,
      'Safe'
    );
    const affected = connections.find((c) => c.riskLevel === overallRisk) || connections[0];
    overallSummary = `${affected.stationCode}: ${affected.riskLevel} — ${affected.reason}`;
  }

  const latestUpdate =
    legs
      .map((l) => l.update.lastUpdatedAt)
      .filter((x): x is string => Boolean(x))
      .sort()
      .reverse()[0] || null;

  return {
    bookingId: booking.id,
    pnr: booking.pnr,
    passengerName: booking.passengerName,
    bookingStatus: booking.status,
    journeyType: connections.length > 0 ? 'connecting' : 'direct',
    originCode: booking.originCode,
    destinationCode: booking.destinationCode,
    journeyDate: booking.journeyDate,
    timezone: IST_TIMEZONE_LABEL,
    mode: feed.mode,
    modeLabel:
      feed.mode === 'verified_live'
        ? 'Verified Live Data'
        : feed.mode === 'demonstration'
        ? 'Demonstration Mode (Simulated Predefined Scenarios)'
        : 'Delay Data Unavailable',
    liveProviderConfigured: feed.liveProviderConfigured,
    disclaimer:
      feed.mode === 'demonstration'
        ? DEMO_RESCUE_DISCLAIMER
        : feed.mode === 'unavailable'
        ? 'No authorised live railway running-status API is configured. SmartRail will never invent live train delays.'
        : 'Delay figures come from the configured verified external railway data provider.',
    passengerProtectionNotice: PASSENGER_PROTECTION_NOTICE,
    scenarioId: scenario,
    overallRisk,
    overallSummary,
    evaluatedAt: new Date(nowMs).toISOString(),
    lastInformationUpdate: latestUpdate,
    sourceLabel: feed.sourceLabel,
    legs,
    connections,
    stationTransferRules: usedRules,
  };
}

export function buildRescueBookingSummary(
  booking: PassengerBooking,
  stations?: { code: string; name: string }[]
): JourneyRescueBookingSummary {
  const evaluation = evaluateJourneyRescue(booking, {
    mode: isLiveDelayProviderConfigured() ? 'live' : 'demo',
    scenario: 'booking_default',
    stations,
  });
  const buffers = evaluation.connections
    .map((c) => c.connectionBufferMinutes)
    .filter((v): v is number => v !== null);
  return {
    bookingId: booking.id,
    pnr: booking.pnr,
    journeyType: evaluation.journeyType,
    legsCount: evaluation.legs.length,
    trainNumber: booking.trainNumber,
    trainName: booking.trainName,
    originCode: booking.originCode,
    destinationCode: booking.destinationCode,
    journeyDate: booking.journeyDate,
    departureTime: booking.departureTime,
    arrivalTime: booking.arrivalTime,
    bookingStatus: booking.status,
    overallRisk: evaluation.overallRisk,
    minBufferMinutes: buffers.length > 0 ? Math.min(...buffers) : null,
    interchangeCodes: evaluation.connections.map((c) => c.stationCode),
  };
}
