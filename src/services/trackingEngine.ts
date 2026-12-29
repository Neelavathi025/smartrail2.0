import {
  getRouteSequenceForTrain,
  RouteStop,
} from '../data/routeSequences';

export type AlertThreshold = '60' | '30' | '10' | 'arrived';

export interface StopStatusItem extends RouteStop {
  state: 'passed' | 'current' | 'upcoming' | 'destination';
  scheduledTime: string;
  estimatedTime: string;
  etaMinutes: number;
}

export interface LiveTrackingSnapshot {
  bookingId?: string;
  pnr?: string;
  trainNumber: string;
  trainName: string;
  corridorName: string;
  dataSource: 'simulated';
  disclaimer: string;
  available: boolean;
  progressPercent: number;
  elapsedMinutes: number;
  totalDurationMinutes: number;
  remainingMinutes: number;
  remainingDistanceKm: number;
  totalDistanceKm: number;
  delayMinutes: number;
  delayStatus: 'On Time' | 'Minor Delay' | 'Delayed' | 'Arrived';
  speedKmh: number;
  currentLocationLabel: string;
  previousStations: RouteStop[];
  currentStation: RouteStop | null;
  nextStation: RouteStop | null;
  upcomingStations: RouteStop[];
  destination: RouteStop | null;
  estimatedArrivalTime: string;
  scheduledArrivalTime: string;
  reportedAt: string;
  mapPosition: { x: number; y: number };
  stops: StopStatusItem[];
}

export interface NotificationPreference {
  bookingId: string;
  enabled: boolean;
  alerts: Record<AlertThreshold, boolean>;
  pushPrepared: boolean;
  soundEnabled: boolean;
  updatedAt: string;
}

export interface TriggeredStopAlert {
  id: string;
  dedupeKey: string;
  bookingId: string;
  pnr: string;
  trainNumber: string;
  threshold: AlertThreshold;
  title: string;
  message: string;
  triggeredAt: string;
  read: boolean;
}

export function addMinutesToTimeString(baseTime: string, minutesToAdd: number): string {
  const [hStr, mStr] = baseTime.split(':');
  const baseMinutes = (Number(hStr) || 0) * 60 + (Number(mStr) || 0);
  const total = (baseMinutes + Math.round(minutesToAdd)) % (24 * 60);
  const safeTotal = total < 0 ? total + 24 * 60 : total;
  const h = Math.floor(safeTotal / 60);
  const m = safeTotal % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function computeTrackingSnapshot(params: {
  bookingId?: string;
  pnr?: string;
  trainNumber: string;
  trainName: string;
  departureTime: string;
  elapsedMinutes: number;
  delayMinutes?: number;
}): LiveTrackingSnapshot {
  const sequence = getRouteSequenceForTrain(params.trainNumber);
  const nowIso = new Date().toISOString();

  if (!sequence || sequence.stops.length < 2) {
    return {
      bookingId: params.bookingId,
      pnr: params.pnr,
      trainNumber: params.trainNumber,
      trainName: params.trainName,
      corridorName: 'Corridor feed unavailable',
      dataSource: 'simulated',
      disclaimer: 'Simulated demonstration mode — no route sequence found for this train.',
      available: false,
      progressPercent: 0,
      elapsedMinutes: 0,
      totalDurationMinutes: 0,
      remainingMinutes: 0,
      remainingDistanceKm: 0,
      totalDistanceKm: 0,
      delayMinutes: 0,
      delayStatus: 'On Time',
      speedKmh: 0,
      currentLocationLabel: 'Tracking telemetry unavailable for this service',
      previousStations: [],
      currentStation: null,
      nextStation: null,
      upcomingStations: [],
      destination: null,
      estimatedArrivalTime: 'Unavailable',
      scheduledArrivalTime: 'Unavailable',
      reportedAt: nowIso,
      mapPosition: { x: 80, y: 130 },
      stops: [],
    };
  }

  const delayMinutes = Math.max(0, Math.round(params.delayMinutes || 0));
  const totalDuration = sequence.totalDurationMinutes;
  const clampedElapsed = Math.max(0, Math.min(totalDuration, params.elapsedMinutes));
  const remainingMinutesScheduled = Math.max(0, totalDuration - clampedElapsed);
  const isArrived = remainingMinutesScheduled <= 0;
  const remainingMinutes = isArrived ? 0 : remainingMinutesScheduled + delayMinutes;
  const progressRatio = totalDuration > 0 ? clampedElapsed / totalDuration : 0;
  const progressPercent = Math.round(progressRatio * 100);
  const remainingDistanceKm = Math.max(
    0,
    Math.round(sequence.totalDistanceKm * (1 - progressRatio))
  );

  // Locate current segment
  let segIndex = 0;
  for (let i = 0; i < sequence.stops.length - 1; i++) {
    if (clampedElapsed >= sequence.stops[i].minutesFromOrigin) {
      segIndex = i;
    }
  }
  const fromStop = sequence.stops[segIndex];
  const toStop = sequence.stops[Math.min(segIndex + 1, sequence.stops.length - 1)];
  const segSpan = Math.max(1, toStop.minutesFromOrigin - fromStop.minutesFromOrigin);
  const segT = isArrived
    ? 1
    : Math.max(0, Math.min(1, (clampedElapsed - fromStop.minutesFromOrigin) / segSpan));

  const mapX = Math.round(fromStop.mapX + (toStop.mapX - fromStop.mapX) * segT);
  const mapY = Math.round(fromStop.mapY + (toStop.mapY - fromStop.mapY) * segT);

  // Stop status list
  const destination = sequence.stops[sequence.stops.length - 1];
  const stops: StopStatusItem[] = sequence.stops.map((stop, idx) => {
    const isLast = idx === sequence.stops.length - 1;
    let state: StopStatusItem['state'] = 'upcoming';
    if (isArrived) {
      state = isLast ? 'destination' : 'passed';
    } else if (idx < segIndex) {
      state = 'passed';
    } else if (idx === segIndex) {
      state = segT < 0.25 ? 'current' : 'passed';
    } else if (isLast) {
      state = 'destination';
    } else {
      state = 'upcoming';
    }

    const etaMinutes = Math.max(
      0,
      Math.round(stop.minutesFromOrigin - clampedElapsed + (stop.minutesFromOrigin > 0 ? delayMinutes : 0))
    );

    return {
      ...stop,
      state,
      scheduledTime: addMinutesToTimeString(params.departureTime, stop.minutesFromOrigin),
      estimatedTime: addMinutesToTimeString(
        params.departureTime,
        stop.minutesFromOrigin + (idx === 0 ? 0 : delayMinutes)
      ),
      etaMinutes,
    };
  });

  const previousStations = sequence.stops.slice(0, isArrived ? sequence.stops.length - 1 : segIndex + (segT >= 0.25 ? 1 : 0));
  const currentStation = isArrived ? destination : segT < 0.25 ? fromStop : null;
  const nextStation = isArrived ? null : toStop;
  const upcomingStations = isArrived
    ? []
    : sequence.stops.slice(segIndex + 1);

  const avgSpeedKmh = Math.round((sequence.totalDistanceKm / sequence.totalDurationMinutes) * 60);
  const speedKmh = isArrived ? 0 : Math.max(68, Math.round(avgSpeedKmh * (0.94 + Math.sin(clampedElapsed) * 0.05)));

  const currentLocationLabel = isArrived
    ? `Arrived at ${destination.name} (${destination.code})`
    : currentStation
    ? `At ${currentStation.name} (${currentStation.code})`
    : `En route between ${fromStop.city} and ${toStop.city} · ${Math.round(
        Math.max(1, toStop.distanceFromOriginKm - (sequence.totalDistanceKm * progressRatio))
      )} km to ${toStop.code}`;

  const delayStatus: LiveTrackingSnapshot['delayStatus'] = isArrived
    ? 'Arrived'
    : delayMinutes === 0
    ? 'On Time'
    : delayMinutes <= 10
    ? 'Minor Delay'
    : 'Delayed';

  return {
    bookingId: params.bookingId,
    pnr: params.pnr,
    trainNumber: params.trainNumber,
    trainName: params.trainName,
    corridorName: sequence.corridorName,
    dataSource: 'simulated',
    disclaimer:
      'Simulated demonstration tracking — GPS feed is not connected to a live railway operator API.',
    available: true,
    progressPercent,
    elapsedMinutes: Math.round(clampedElapsed),
    totalDurationMinutes: totalDuration,
    remainingMinutes,
    remainingDistanceKm,
    totalDistanceKm: sequence.totalDistanceKm,
    delayMinutes,
    delayStatus,
    speedKmh,
    currentLocationLabel,
    previousStations,
    currentStation,
    nextStation,
    upcomingStations,
    destination,
    scheduledArrivalTime: addMinutesToTimeString(params.departureTime, totalDuration),
    estimatedArrivalTime: addMinutesToTimeString(params.departureTime, totalDuration + delayMinutes),
    reportedAt: nowIso,
    mapPosition: { x: mapX, y: mapY },
    stops,
  };
}
