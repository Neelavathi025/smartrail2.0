import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRouteSequenceForTrain } from '../src/data/routeSequences.ts';
import { addMinutesToTimeString } from '../src/services/trackingEngine.ts';
import {
  BookingTrackingRecord,
  BookingTrackingSummary,
  DemoJourneyStage,
  JourneyStatus,
  LegTrackingInfo,
  PassengerBooking,
  PersistedAlertPreferences,
  PersistedSmartAlert,
  SmartAlertThreshold,
  TrackingStopItem,
} from '../src/types/railway.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TRACKING_DB_FILE = path.resolve(__dirname, 'data', 'smartrail-tracking.json');

interface TrackingDbSchema {
  stagesByBookingId: Record<string, { stage: DemoJourneyStage; updatedAt: string }>;
  alertPreferencesByBookingId: Record<string, PersistedAlertPreferences>;
  alerts: PersistedSmartAlert[];
}

function createEmptyDb(): TrackingDbSchema {
  return {
    stagesByBookingId: {},
    alertPreferencesByBookingId: {},
    alerts: [],
  };
}

function loadDb(): TrackingDbSchema {
  try {
    if (!fs.existsSync(TRACKING_DB_FILE)) return createEmptyDb();
    const raw = fs.readFileSync(TRACKING_DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<TrackingDbSchema>;
    return {
      stagesByBookingId:
        parsed.stagesByBookingId && typeof parsed.stagesByBookingId === 'object'
          ? parsed.stagesByBookingId
          : {},
      alertPreferencesByBookingId:
        parsed.alertPreferencesByBookingId &&
        typeof parsed.alertPreferencesByBookingId === 'object'
          ? parsed.alertPreferencesByBookingId
          : {},
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
    };
  } catch {
    return createEmptyDb();
  }
}

const db: TrackingDbSchema = loadDb();

function persistDb(): void {
  try {
    const dir = path.dirname(TRACKING_DB_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${TRACKING_DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmp, TRACKING_DB_FILE);
  } catch (err) {
    console.error('Failed to persist live tracking DB:', err);
  }
}

export const DEMO_DATA_DISCLAIMER =
  'Demonstration Tracking Mode: No authorised live Indian Railway GPS / NTES data provider is connected. Train positions, delays, and station updates use predefined simulated records stored on the SmartRail backend.';

/** Predefined deterministic demonstration stages mapped by train number (no randomness). */
const DEFAULT_STAGE_BY_TRAIN: Record<string, DemoJourneyStage> = {
  '12028': 'in_transit_55',
  '12007': 'approaching_28',
  '20607': 'departed',
  '16526': 'delayed_18',
  '12951': 'boarding',
  '12627': 'scheduled',
  '12614': 'in_transit_55',
  '12613': 'departed',
  '12628': 'delayed_18',
};

const VALID_STAGES: ReadonlySet<DemoJourneyStage> = new Set([
  'default',
  'scheduled',
  'boarding',
  'departed',
  'in_transit_55',
  'approaching_28',
  'final_approach_8',
  'arrived',
  'delayed_18',
]);

export function isValidDemoStage(value: unknown): value is DemoJourneyStage {
  return typeof value === 'string' && VALID_STAGES.has(value as DemoJourneyStage);
}

interface StageMetrics {
  elapsedMinutes: number;
  delayMinutes: number;
  status: JourneyStatus;
}

function resolveStageMetrics(
  stage: DemoJourneyStage,
  totalDuration: number,
  bookingStatus: PassengerBooking['status'],
  trainNumber: string
): StageMetrics {
  if (bookingStatus === 'Cancelled') {
    return { elapsedMinutes: 0, delayMinutes: 0, status: 'Cancelled' };
  }
  if (bookingStatus === 'Completed') {
    return { elapsedMinutes: totalDuration, delayMinutes: 0, status: 'Arrived' };
  }

  const effectiveStage: DemoJourneyStage =
    stage === 'default'
      ? DEFAULT_STAGE_BY_TRAIN[trainNumber.toUpperCase()] || 'in_transit_55'
      : stage;

  switch (effectiveStage) {
    case 'scheduled':
      return { elapsedMinutes: 0, delayMinutes: 0, status: 'Scheduled' };
    case 'boarding':
      return { elapsedMinutes: 0, delayMinutes: 0, status: 'Boarding' };
    case 'departed':
      return {
        elapsedMinutes: Math.max(10, Math.round(totalDuration * 0.16)),
        delayMinutes: 0,
        status: 'Departed',
      };
    case 'in_transit_55':
      return {
        elapsedMinutes: Math.max(0, totalDuration - 55),
        delayMinutes: 0,
        status: 'In Transit',
      };
    case 'approaching_28':
      return {
        elapsedMinutes: Math.max(0, totalDuration - 28),
        delayMinutes: 0,
        status: 'Approaching Station',
      };
    case 'final_approach_8':
      return {
        elapsedMinutes: Math.max(0, totalDuration - 8),
        delayMinutes: 0,
        status: 'Approaching Station',
      };
    case 'arrived':
      return { elapsedMinutes: totalDuration, delayMinutes: 0, status: 'Arrived' };
    case 'delayed_18':
      return {
        elapsedMinutes: Math.round(totalDuration * 0.48),
        delayMinutes: 18,
        status: 'Delayed',
      };
    default:
      return {
        elapsedMinutes: Math.round(totalDuration * 0.45),
        delayMinutes: 0,
        status: 'In Transit',
      };
  }
}

function defaultAlertPreferences(bookingId: string): PersistedAlertPreferences {
  return {
    bookingId,
    enabled: true,
    alerts: {
      '60': true,
      '30': true,
      '10': true,
      arrived: true,
    },
    browserNotificationsEnabled: false,
    updatedAt: new Date().toISOString(),
  };
}

export function getAlertPreferences(bookingId: string): PersistedAlertPreferences {
  return db.alertPreferencesByBookingId[bookingId] || defaultAlertPreferences(bookingId);
}

export function saveAlertPreferences(
  bookingId: string,
  patch: Partial<{
    enabled: boolean;
    alerts: Partial<Record<SmartAlertThreshold, boolean>>;
    browserNotificationsEnabled: boolean;
  }>
): PersistedAlertPreferences {
  const existing = getAlertPreferences(bookingId);
  const next: PersistedAlertPreferences = {
    bookingId,
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : existing.enabled,
    alerts: {
      '60': typeof patch.alerts?.['60'] === 'boolean' ? patch.alerts['60'] : existing.alerts['60'],
      '30': typeof patch.alerts?.['30'] === 'boolean' ? patch.alerts['30'] : existing.alerts['30'],
      '10': typeof patch.alerts?.['10'] === 'boolean' ? patch.alerts['10'] : existing.alerts['10'],
      arrived:
        typeof patch.alerts?.arrived === 'boolean'
          ? patch.alerts.arrived
          : existing.alerts.arrived,
    },
    browserNotificationsEnabled:
      typeof patch.browserNotificationsEnabled === 'boolean'
        ? patch.browserNotificationsEnabled
        : existing.browserNotificationsEnabled,
    updatedAt: new Date().toISOString(),
  };
  db.alertPreferencesByBookingId[bookingId] = next;
  persistDb();
  return next;
}

export function setBookingDemoStage(bookingId: string, stage: DemoJourneyStage): string {
  const updatedAt = new Date().toISOString();
  db.stagesByBookingId[bookingId] = { stage, updatedAt };
  persistDb();
  return updatedAt;
}

export function getAlertsForBooking(bookingId: string): PersistedSmartAlert[] {
  return db.alerts.filter((a) => a.bookingId === bookingId);
}

export function acknowledgeBookingAlert(
  bookingId: string,
  alertId: string
): PersistedSmartAlert[] {
  let changed = false;
  for (const alert of db.alerts) {
    if (alert.bookingId === bookingId && alert.id === alertId && !alert.acknowledged) {
      alert.acknowledged = true;
      changed = true;
    }
  }
  if (changed) persistDb();
  return getAlertsForBooking(bookingId);
}

export function resetAlertsForBooking(bookingId: string): void {
  const before = db.alerts.length;
  db.alerts = db.alerts.filter((a) => a.bookingId !== bookingId);
  if (db.alerts.length !== before) {
    persistDb();
  }
}

function buildLegTracking(params: {
  legIndex: number;
  trainNumber: string;
  trainName: string;
  originCode: string;
  destinationCode: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  distanceKm: number;
  classType: PassengerBooking['classType'];
  coach: string;
  seats: string;
  platform: string;
  bookingStatus: PassengerBooking['status'];
  stage: DemoJourneyStage;
  interchangeAfter?: PassengerBooking['interchanges'] extends (infer U)[] | undefined
    ? U
    : undefined;
}): LegTrackingInfo {
  const seq = getRouteSequenceForTrain(params.trainNumber);
  if (!seq || seq.stops.length < 2) {
    return {
      legIndex: params.legIndex,
      trainNumber: params.trainNumber,
      trainName: params.trainName,
      corridorName: 'Route telemetry unavailable',
      originCode: params.originCode,
      destinationCode: params.destinationCode,
      departureTime: params.departureTime,
      scheduledArrivalTime: params.arrivalTime,
      estimatedArrivalTime: params.arrivalTime,
      durationMinutes: params.durationMinutes,
      distanceKm: params.distanceKm,
      classType: params.classType,
      coach: params.coach,
      seats: params.seats,
      platform: params.platform,
      trackingAvailable: false,
      unavailableReason: `Predefined station sequence is not available for train ${params.trainNumber}.`,
      status:
        params.bookingStatus === 'Cancelled'
          ? 'Cancelled'
          : params.bookingStatus === 'Completed'
          ? 'Arrived'
          : 'Scheduled',
      delayMinutes: 0,
      progressPercent: params.bookingStatus === 'Completed' ? 100 : 0,
      remainingMinutes: params.bookingStatus === 'Completed' ? 0 : params.durationMinutes,
      remainingDistanceKm: params.bookingStatus === 'Completed' ? 0 : params.distanceKm,
      currentOrLastStationCode: null,
      currentOrLastStationName: null,
      nextStationCode: null,
      nextStationName: null,
      statusSummary:
        params.bookingStatus === 'Cancelled'
          ? 'Booking cancelled — service is not tracked.'
          : 'Tracking feed unavailable for this train service.',
      stops: [],
      interchangeAfter: params.interchangeAfter,
    };
  }

  const metrics = resolveStageMetrics(
    params.stage,
    seq.totalDurationMinutes,
    params.bookingStatus,
    params.trainNumber
  );

  const clampedElapsed = Math.max(0, Math.min(seq.totalDurationMinutes, metrics.elapsedMinutes));
  const isCancelled = metrics.status === 'Cancelled';
  const isArrived = metrics.status === 'Arrived';
  const isPreDeparture = metrics.status === 'Scheduled' || metrics.status === 'Boarding';

  const progressRatio = isCancelled
    ? 0
    : seq.totalDurationMinutes > 0
    ? clampedElapsed / seq.totalDurationMinutes
    : 0;
  const progressPercent = isArrived ? 100 : Math.round(progressRatio * 100);
  const remainingScheduled = Math.max(0, seq.totalDurationMinutes - clampedElapsed);
  const remainingMinutes = isCancelled
    ? seq.totalDurationMinutes
    : isArrived
    ? 0
    : remainingScheduled + metrics.delayMinutes;
  const remainingDistanceKm = isArrived
    ? 0
    : Math.max(0, Math.round(seq.totalDistanceKm * (1 - progressRatio)));

  // Determine current/passed segment deterministically
  let currentIdx = 0;
  if (isArrived) {
    currentIdx = seq.stops.length - 1;
  } else if (!isPreDeparture && !isCancelled) {
    for (let i = 0; i < seq.stops.length; i++) {
      if (clampedElapsed >= seq.stops[i].minutesFromOrigin) {
        currentIdx = i;
      }
    }
  }

  const stops: TrackingStopItem[] = seq.stops.map((stop, idx) => {
    const isOrigin = idx === 0;
    const isLast = idx === seq.stops.length - 1;
    const haltMinutes = isOrigin || isLast ? 0 : idx === seq.stops.length - 2 ? 3 : 5;
    const scheduledArr = isOrigin
      ? 'Origin'
      : addMinutesToTimeString(params.departureTime, stop.minutesFromOrigin);
    const scheduledDep = isLast
      ? 'Terminus'
      : addMinutesToTimeString(params.departureTime, stop.minutesFromOrigin + haltMinutes);
    const estimatedArr = isOrigin
      ? 'Origin'
      : addMinutesToTimeString(
          params.departureTime,
          stop.minutesFromOrigin + metrics.delayMinutes
        );
    const estimatedDep = isLast
      ? 'Terminus'
      : addMinutesToTimeString(
          params.departureTime,
          stop.minutesFromOrigin + haltMinutes + (isOrigin ? 0 : metrics.delayMinutes)
        );

    let state: TrackingStopItem['state'] = 'upcoming';
    if (isCancelled) {
      state = isLast ? 'destination' : 'upcoming';
    } else if (isArrived) {
      state = isLast ? 'destination' : 'completed';
    } else if (isPreDeparture) {
      state = isOrigin ? 'current' : isLast ? 'destination' : 'upcoming';
    } else if (idx < currentIdx) {
      state = 'completed';
    } else if (idx === currentIdx) {
      state = 'current';
    } else if (isLast) {
      state = 'destination';
    } else {
      state = 'upcoming';
    }

    return {
      code: stop.code,
      name: stop.name,
      city: stop.city,
      distanceFromOriginKm: stop.distanceFromOriginKm,
      platform: stop.platform,
      scheduledArrival: scheduledArr,
      scheduledDeparture: scheduledDep,
      estimatedArrival: estimatedArr,
      estimatedDeparture: estimatedDep,
      haltMinutes,
      state,
    };
  });

  const currentStop = isCancelled ? null : stops[currentIdx] || stops[0];
  const nextStop =
    isCancelled || isArrived ? null : stops[Math.min(currentIdx + 1, stops.length - 1)] || null;

  const scheduledArrivalTime = addMinutesToTimeString(
    params.departureTime,
    seq.totalDurationMinutes
  );
  const estimatedArrivalTime = addMinutesToTimeString(
    params.departureTime,
    seq.totalDurationMinutes + metrics.delayMinutes
  );

  let statusSummary = '';
  if (isCancelled) {
    statusSummary = 'This reservation has been cancelled. Tracking updates are stopped.';
  } else if (isArrived) {
    statusSummary = `Arrived at ${stops[stops.length - 1].name} (${stops[stops.length - 1].code}).`;
  } else if (metrics.status === 'Scheduled') {
    statusSummary = `Scheduled to depart from ${stops[0].name} (${stops[0].code}) at ${params.departureTime} IST.`;
  } else if (metrics.status === 'Boarding') {
    statusSummary = `Boarding at ${stops[0].name} (${stops[0].code}), ${stops[0].platform}.`;
  } else if (metrics.status === 'Delayed') {
    statusSummary = `Delayed by ${metrics.delayMinutes} min. Last reported at ${currentStop?.name} (${currentStop?.code}); next halt ${nextStop?.name} (${nextStop?.code}).`;
  } else if (metrics.status === 'Approaching Station' && nextStop) {
    statusSummary = `Approaching ${nextStop.name} (${nextStop.code}). Estimated arrival ${estimatedArrivalTime} IST.`;
  } else if (nextStop) {
    statusSummary = `Last reported at ${currentStop?.name} (${currentStop?.code}). En route to ${nextStop.name} (${nextStop.code}).`;
  } else {
    statusSummary = `In transit toward ${stops[stops.length - 1].name}.`;
  }

  return {
    legIndex: params.legIndex,
    trainNumber: params.trainNumber,
    trainName: params.trainName,
    corridorName: seq.corridorName,
    originCode: params.originCode,
    destinationCode: params.destinationCode,
    departureTime: params.departureTime,
    scheduledArrivalTime,
    estimatedArrivalTime,
    durationMinutes: seq.totalDurationMinutes,
    distanceKm: seq.totalDistanceKm,
    classType: params.classType,
    coach: params.coach,
    seats: params.seats,
    platform: params.platform,
    trackingAvailable: true,
    status: metrics.status,
    delayMinutes: metrics.delayMinutes,
    progressPercent,
    remainingMinutes,
    remainingDistanceKm,
    currentOrLastStationCode: currentStop?.code || null,
    currentOrLastStationName: currentStop?.name || null,
    nextStationCode: nextStop?.code || null,
    nextStationName: nextStop?.name || null,
    statusSummary,
    stops,
    interchangeAfter: params.interchangeAfter,
  };
}

export function buildBookingTrackingRecord(booking: PassengerBooking): BookingTrackingRecord {
  const saved = db.stagesByBookingId[booking.id];
  const activeStage: DemoJourneyStage = saved?.stage || 'default';

  const sourceLegs =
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
            durationMinutes: getRouteSequenceForTrain(booking.trainNumber)?.totalDurationMinutes || 0,
            distanceKm: getRouteSequenceForTrain(booking.trainNumber)?.totalDistanceKm || 0,
            classType: booking.classType,
            coach: booking.coach,
            seats: booking.seats,
            platform: booking.platform,
            farePerPassenger: booking.totalFare,
            subtotalFare: booking.totalFare,
          },
        ];

  const isConnecting = sourceLegs.length > 1;

  const legInfos: LegTrackingInfo[] = sourceLegs.map((leg, idx) => {
    // For connecting journeys in demo mode, earlier legs advance cleanly when user jumps forward
    let legStage: DemoJourneyStage = activeStage;
    if (isConnecting && booking.status !== 'Cancelled' && booking.status !== 'Completed') {
      if (activeStage === 'default') {
        legStage = idx === 0 ? 'approaching_28' : 'scheduled';
      } else if (
        activeStage === 'in_transit_55' ||
        activeStage === 'approaching_28' ||
        activeStage === 'final_approach_8' ||
        activeStage === 'arrived'
      ) {
        legStage = idx < sourceLegs.length - 1 ? 'arrived' : activeStage;
      } else if (activeStage === 'scheduled' || activeStage === 'boarding') {
        legStage = idx === 0 ? activeStage : 'scheduled';
      } else if (activeStage === 'departed' || activeStage === 'delayed_18') {
        legStage = idx === 0 ? activeStage : 'scheduled';
      }
    }

    return buildLegTracking({
      legIndex: idx,
      trainNumber: leg.trainNumber,
      trainName: leg.trainName,
      originCode: leg.originCode,
      destinationCode: leg.destinationCode,
      departureTime: leg.departureTime,
      arrivalTime: leg.arrivalTime,
      durationMinutes: leg.durationMinutes,
      distanceKm: leg.distanceKm,
      classType: leg.classType,
      coach: leg.coach,
      seats: leg.seats,
      platform: leg.platform,
      bookingStatus: booking.status,
      stage: legStage,
      interchangeAfter: booking.interchanges?.[idx],
    });
  });

  const trackingAvailable = legInfos.some((l) => l.trackingAvailable);
  const activeLeg =
    legInfos.find((l) => l.status !== 'Arrived' && l.status !== 'Cancelled') ||
    legInfos[legInfos.length - 1];

  let journeyStatus: JourneyStatus = activeLeg?.status || 'Scheduled';
  if (booking.status === 'Cancelled') {
    journeyStatus = 'Cancelled';
  } else if (booking.status === 'Completed') {
    journeyStatus = 'Arrived';
  } else if (!trackingAvailable) {
    journeyStatus = 'Scheduled';
  }

  const totalDist = legInfos.reduce((sum, l) => sum + l.distanceKm, 0);
  const remainingDist = legInfos.reduce((sum, l) => sum + l.remainingDistanceKm, 0);
  const overallProgressPercent =
    booking.status === 'Cancelled'
      ? 0
      : booking.status === 'Completed'
      ? 100
      : totalDist > 0
      ? Math.round(((totalDist - remainingDist) / totalDist) * 100)
      : activeLeg?.progressPercent || 0;

  const overallRemainingMinutes =
    booking.status === 'Completed'
      ? 0
      : booking.status === 'Cancelled'
      ? 0
      : legInfos.reduce((sum, l) => sum + l.remainingMinutes, 0);

  const maxDelay = legInfos.reduce((m, l) => Math.max(m, l.delayMinutes), 0);

  return {
    booking,
    journeyStatus,
    dataSource: 'demonstration',
    dataSourceLabel: 'Demonstration Tracking Mode (Predefined Simulated Data)',
    liveProviderConnected: false,
    disclaimer: DEMO_DATA_DISCLAIMER,
    trackingAvailable,
    unavailableReason: trackingAvailable
      ? undefined
      : `No predefined tracking sequence is currently configured for train ${booking.trainNumber}.`,
    activeStage,
    lastUpdatedAt: saved?.updatedAt || new Date().toISOString(),
    overallProgressPercent,
    overallRemainingMinutes,
    overallRemainingDistanceKm: remainingDist,
    delayMinutes: maxDelay,
    legs: legInfos,
    alertPreferences: getAlertPreferences(booking.id),
    alerts: getAlertsForBooking(booking.id),
  };
}

export function buildBookingTrackingSummary(booking: PassengerBooking): BookingTrackingSummary {
  const rec = buildBookingTrackingRecord(booking);
  return {
    bookingId: booking.id,
    pnr: booking.pnr,
    trainNumber: booking.trainNumber,
    trainName: booking.trainName,
    originCode: booking.originCode,
    boardingStationCode: booking.boardingStationCode || booking.originCode,
    destinationCode: booking.destinationCode,
    journeyDate: booking.journeyDate,
    departureTime: booking.departureTime,
    arrivalTime: booking.arrivalTime,
    bookingStatus: booking.status,
    journeyType: booking.journeyType || (booking.legs && booking.legs.length > 1 ? 'connecting' : 'direct'),
    legsCount: booking.legs && booking.legs.length > 0 ? booking.legs.length : 1,
    journeyStatus: rec.journeyStatus,
    trackingAvailable: rec.trackingAvailable,
  };
}

export function evaluateAndPersistSmartAlerts(
  booking: PassengerBooking,
  userId: string
): { created: PersistedSmartAlert[]; alerts: PersistedSmartAlert[]; record: BookingTrackingRecord } {
  const record = buildBookingTrackingRecord(booking);
  const prefs = record.alertPreferences;

  if (
    !prefs.enabled ||
    !record.trackingAvailable ||
    booking.status === 'Cancelled'
  ) {
    return { created: [], alerts: record.alerts, record };
  }

  const finalLeg = record.legs[record.legs.length - 1];
  const destStop = finalLeg?.stops[finalLeg.stops.length - 1];
  if (!destStop) {
    return { created: [], alerts: record.alerts, record };
  }

  const existingKeys = new Set(db.alerts.map((a) => a.dedupeKey));
  const rem = record.overallRemainingMinutes;
  const created: PersistedSmartAlert[] = [];

  const checks: {
    threshold: SmartAlertThreshold;
    match: boolean;
    title: string;
    message: string;
  }[] = [
    {
      threshold: '60',
      match: rem <= 60 && rem > 30,
      title: `60 min before ${destStop.city} (${destStop.code})`,
      message: `Train ${finalLeg.trainNumber} (${finalLeg.trainName}) is estimated to reach ${destStop.name} at ${finalLeg.estimatedArrivalTime} IST. Remaining: ${record.overallRemainingDistanceKm} km.`,
    },
    {
      threshold: '30',
      match: rem <= 30 && rem > 10,
      title: `30 min before ${destStop.city} (${destStop.code})`,
      message: `Prepare luggage for ${destStop.platform}. Estimated arrival ${finalLeg.estimatedArrivalTime} IST (${record.overallRemainingDistanceKm} km remaining).`,
    },
    {
      threshold: '10',
      match: rem <= 10 && rem > 0,
      title: `10 min before ${destStop.city} (${destStop.code})`,
      message: `Approaching ${destStop.name} (${destStop.code}), expected on ${destStop.platform}.`,
    },
    {
      threshold: 'arrived',
      match: rem <= 0 || record.journeyStatus === 'Arrived',
      title: `Arrived at ${destStop.city} (${destStop.code})`,
      message: `Train ${finalLeg.trainNumber} (${finalLeg.trainName}) has reached ${destStop.name} (${destStop.code}), ${destStop.platform}.`,
    },
  ];

  const nowTime = new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  for (const check of checks) {
    if (!prefs.alerts[check.threshold]) continue;
    const dedupeKey = `${booking.id}::stop_alert_${check.threshold}`;
    if (check.match && !existingKeys.has(dedupeKey)) {
      const entry: PersistedSmartAlert = {
        id: `salert-${Date.now()}-${check.threshold}`,
        dedupeKey,
        bookingId: booking.id,
        userId,
        pnr: booking.pnr,
        trainNumber: finalLeg.trainNumber,
        threshold: check.threshold,
        title: check.title,
        message: check.message,
        triggeredAt: `${nowTime} IST`,
        acknowledged: false,
      };
      db.alerts.unshift(entry);
      existingKeys.add(dedupeKey);
      created.push(entry);
    }
  }

  if (created.length > 0) {
    persistDb();
  }

  const updatedRecord: BookingTrackingRecord = {
    ...record,
    alerts: getAlertsForBooking(booking.id),
  };

  return {
    created,
    alerts: updatedRecord.alerts,
    record: updatedRecord,
  };
}
