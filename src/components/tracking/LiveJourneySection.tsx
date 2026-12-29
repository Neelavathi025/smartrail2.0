import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Info,
  MapPin,
  MessageSquareText,
  Pause,
  Play,
  RotateCcw,
  TrainFront,
} from 'lucide-react';
import { formatDuration } from '../../data/seedData';
import { getRouteSequenceForTrain } from '../../data/routeSequences';
import { notificationService } from '../../services/notificationService';
import {
  computeTrackingSnapshot,
  LiveTrackingSnapshot,
  NotificationPreference,
  TriggeredStopAlert,
} from '../../services/trackingEngine';
import { PassengerBooking } from '../../types/railway';
import { InteractiveRouteMap } from './InteractiveRouteMap';
import { NotificationSettingsCard } from './NotificationSettingsCard';

interface LiveJourneySectionProps {
  bookings: PassengerBooking[];
  selectedBookingId?: string;
  onSelectBooking: (bookingId: string) => void;
  onSyncSnapshot: (snapshot: LiveTrackingSnapshot) => void;
  onAskAssistant: (prompt: string) => void;
}

export function LiveJourneySection({
  bookings,
  selectedBookingId,
  onSelectBooking,
  onSyncSnapshot,
  onAskAssistant,
}: LiveJourneySectionProps) {
  const trackableBookings = useMemo(
    () => bookings.filter((b) => b.status === 'Confirmed' || b.status === 'Waitlisted'),
    [bookings]
  );

  const activeBooking = useMemo(() => {
    if (trackableBookings.length === 0) return null;
    return (
      trackableBookings.find((b) => b.id === selectedBookingId) || trackableBookings[0]
    );
  }, [trackableBookings, selectedBookingId]);

  const sequence = activeBooking
    ? getRouteSequenceForTrain(activeBooking.trainNumber)
    : null;
  const maxDuration = sequence?.totalDurationMinutes || 190;

  const [elapsedMinutes, setElapsedMinutes] = useState<number>(() =>
    Math.round(maxDuration * 0.45)
  );
  const [delayMinutes, setDelayMinutes] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(10);
  const [simulateFeedOutage, setSimulateFeedOutage] = useState<boolean>(false);

  const [preference, setPreference] = useState<NotificationPreference>(() =>
    notificationService.getPreference(activeBooking?.id || 'default')
  );
  const [alerts, setAlerts] = useState<TriggeredStopAlert[]>([]);
  const [latestToast, setLatestToast] = useState<TriggeredStopAlert | null>(null);

  useEffect(() => {
    if (!activeBooking) return;
    const seq = getRouteSequenceForTrain(activeBooking.trainNumber);
    const dur = seq?.totalDurationMinutes || 300;
    setElapsedMinutes(Math.round(dur * 0.45));
    setDelayMinutes(activeBooking.trainNumber === '16526' ? 8 : 0);
    setIsPlaying(false);
    setSimulateFeedOutage(false);
    setPreference(notificationService.getPreference(activeBooking.id));
    setAlerts(notificationService.getAlerts(activeBooking.id));
    setLatestToast(null);
  }, [activeBooking?.id]);

  useEffect(() => {
    if (!isPlaying || !activeBooking || simulateFeedOutage) return;
    const timer = window.setInterval(() => {
      setElapsedMinutes((prev) => {
        const next = prev + speedMultiplier * 0.25;
        if (next >= maxDuration) {
          setIsPlaying(false);
          return maxDuration;
        }
        return next;
      });
    }, 500);
    return () => window.clearInterval(timer);
  }, [isPlaying, speedMultiplier, maxDuration, activeBooking, simulateFeedOutage]);

  const snapshot: LiveTrackingSnapshot | null = useMemo(() => {
    if (!activeBooking) return null;
    if (simulateFeedOutage) {
      return computeTrackingSnapshot({
        bookingId: activeBooking.id,
        pnr: activeBooking.pnr,
        trainNumber: 'UNAVAILABLE',
        trainName: activeBooking.trainName,
        departureTime: activeBooking.departureTime,
        elapsedMinutes: 0,
        delayMinutes: 0,
      });
    }
    return computeTrackingSnapshot({
      bookingId: activeBooking.id,
      pnr: activeBooking.pnr,
      trainNumber: activeBooking.trainNumber,
      trainName: activeBooking.trainName,
      departureTime: activeBooking.departureTime,
      elapsedMinutes,
      delayMinutes,
    });
  }, [activeBooking, elapsedMinutes, delayMinutes, simulateFeedOutage]);

  useEffect(() => {
    if (!snapshot) return;
    onSyncSnapshot(snapshot);
    void fetch('/api/tracking/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookingId: snapshot.bookingId,
        pnr: snapshot.pnr,
        trainNumber: activeBooking?.trainNumber || snapshot.trainNumber,
        trainName: snapshot.trainName,
        departureTime: activeBooking?.departureTime || '07:15',
        elapsedMinutes: Math.round(elapsedMinutes),
        delayMinutes,
      }),
    }).catch(() => {
      // Keep UI functional even if sync request is interrupted
    });
  }, [snapshot?.elapsedMinutes, snapshot?.delayMinutes, snapshot?.available, activeBooking?.id]);

  useEffect(() => {
    if (!activeBooking || !snapshot || !snapshot.available) return;
    const result = notificationService.evaluateThresholds({
      bookingId: activeBooking.id,
      pnr: activeBooking.pnr,
      snapshot,
      preference,
    });
    setAlerts(result.allForBooking);
    if (result.created.length > 0) {
      setLatestToast(result.created[0]);
    }
  }, [snapshot?.remainingMinutes, snapshot?.delayStatus, preference, activeBooking?.id]);

  const handleSavePreference = (next: NotificationPreference) => {
    const saved = notificationService.savePreference(next);
    setPreference(saved);
  };

  const handleMarkRead = (alertId: string) => {
    if (!activeBooking) return;
    const updated = notificationService.markAlertRead(alertId);
    setAlerts(updated.filter((a) => a.bookingId === activeBooking.id));
    if (latestToast?.id === alertId) setLatestToast(null);
  };

  const handleResetAlerts = () => {
    if (!activeBooking) return;
    notificationService.clearAlertsForBooking(activeBooking.id);
    setAlerts([]);
    setLatestToast(null);
  };

  const jumpToMinutesRemaining = (minutesLeft: number) => {
    setSimulateFeedOutage(false);
    setIsPlaying(false);
    const target = Math.max(0, Math.min(maxDuration, maxDuration - minutesLeft));
    setElapsedMinutes(target);
  };

  if (!activeBooking || !snapshot) {
    return (
      <section className="bg-white rounded-[2px] border-2 border-[#17365D] p-10 text-center">
        <TrainFront className="h-8 w-8 text-[#4F5863] mx-auto mb-3" />
        <h1 className="font-display text-2xl font-bold uppercase text-[#17365D]">
          No Active Bookings to Track
        </h1>
        <p className="text-sm text-[#4F5863] mt-1.5 max-w-md mx-auto">
          Book a train from Explore Trains to open the live station information board and smart stop alerts.
        </p>
      </section>
    );
  }

  const prevStopRaw =
    snapshot.available && snapshot.previousStations.length > 0
      ? snapshot.previousStations[snapshot.previousStations.length - 1]
      : null;
  const prevStop = prevStopRaw
    ? snapshot.stops.find((s) => s.code === prevStopRaw.code) || null
    : null;
  const nextStop =
    snapshot.available && snapshot.nextStation
      ? snapshot.stops.find((s) => s.code === snapshot.nextStation?.code) || null
      : null;

  return (
    <div className="space-y-6">
      {/* Header & Train Selector */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b-2 border-[#17365D]">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#8C6300]">
            Platform Information Display · Simulated Feed
          </p>
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-wide text-[#17365D]">
            Live Train Status Board
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select booked train to track"
            value={activeBooking.id}
            onChange={(e) => onSelectBooking(e.target.value)}
            className="h-10 px-3 rounded-[2px] border-2 border-[#17365D] bg-white text-sm font-semibold text-[#252A30]"
          >
            {trackableBookings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.trainNumber} · {b.originCode} → {b.destinationCode} ({b.pnr})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              onAskAssistant(
                `Where is my train ${activeBooking.trainNumber} currently and when will I reach my destination?`
              )
            }
            className="h-10 px-4 rounded-[2px] bg-[#17365D] hover:bg-[#26734D] text-white font-display text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <MessageSquareText className="h-4 w-4 text-[#E5B52B]" />
            <span>Ask Enquiry Desk</span>
          </button>
        </div>
      </div>

      {/* Simulated Disclosure Notice */}
      <div className="bg-[#FCF4D9] border-2 border-[#E5B52B] rounded-[2px] px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2 text-xs text-[#252A30]">
          <Info className="h-4 w-4 text-[#8C6300] shrink-0 mt-0.5" />
          <p>
            <strong>Simulated demonstration mode:</strong> Genuine Indian Railway GPS / NTES live telemetry is not connected. Positions and IST arrivals are simulated.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSimulateFeedOutage((prev) => !prev)}
          className="font-display text-xs font-bold uppercase tracking-wider text-[#17365D] underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          {simulateFeedOutage ? 'Restore Feed' : 'Test Offline State'}
        </button>
      </div>

      {/* Active Alert Banner */}
      {latestToast && (
        <div
          role="status"
          className="bg-[#252A30] text-white border-l-4 border-[#E5B52B] rounded-[2px] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div>
            <p className="font-mono text-[11px] font-bold uppercase text-[#E5B52B]">
              Station Stop Alert · Train {latestToast.trainNumber}
            </p>
            <p className="font-display text-lg font-bold uppercase mt-0.5">{latestToast.title}</p>
            <p className="text-xs text-[#E6EBF1] mt-0.5">{latestToast.message}</p>
          </div>
          <button
            type="button"
            onClick={() => handleMarkRead(latestToast.id)}
            className="px-4 py-2 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] font-display text-xs font-bold uppercase tracking-wider text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Acknowledge
          </button>
        </div>
      )}

      {/* DIGITAL STATION INFORMATION BOARD */}
      <section className="bg-[#252A30] text-[#F4F0E6] border-2 border-[#1A1D21] rounded-[2px] overflow-hidden">
        <div className="bg-[#1A1E23] px-5 py-3 border-b-2 border-[#E5B52B] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="bg-[#E5B52B] text-[#1A1D21] font-board text-lg font-extrabold px-2.5 py-0.5 rounded-[1px]">
              {activeBooking.trainNumber}
            </span>
            <h2 className="font-display text-xl font-bold uppercase tracking-wide text-white">
              {activeBooking.trainName}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums">
            <span className="text-[#E5B52B]">PNR: {activeBooking.pnr}</span>
            <span>COACH: <strong className="text-white">{activeBooking.coach}</strong></span>
            <span>BERTH: <strong className="text-white">{activeBooking.seats}</strong></span>
            <span>PF: <strong className="text-[#E5B52B]">{activeBooking.platform}</strong></span>
          </div>
        </div>

        {/* 4-Column Board Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10">
          <div className="p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#E5B52B]">
              Previous Station
            </p>
            <p className="font-board text-2xl font-bold text-white mt-1 truncate">
              {snapshot.available
                ? prevStop
                  ? `${prevStop.city} (${prevStop.code})`
                  : 'Origin Station'
                : 'OFFLINE'}
            </p>
            <p className="font-mono text-[11px] text-[#B8C7D9] mt-0.5">
              {prevStop ? `Departed ${prevStop.scheduledTime} IST` : activeBooking.originCode}
            </p>
          </div>

          <div className="p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#E5B52B]">
              Next Halt / Arrival
            </p>
            <p className="font-board text-2xl font-bold text-white mt-1 truncate">
              {snapshot.available
                ? snapshot.nextStation
                  ? `${snapshot.nextStation.city} (${snapshot.nextStation.code})`
                  : 'DESTINATION REACHED'
                : 'OFFLINE'}
            </p>
            <p className="font-mono text-[11px] text-[#B8C7D9] mt-0.5 tabular-nums">
              {snapshot.available && nextStop
                ? `${nextStop.platform} · ETA ${nextStop.estimatedTime} IST`
                : snapshot.destination?.platform || '--'}
            </p>
          </div>

          <div className="p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#E5B52B]">
              Destination Countdown
            </p>
            <p className="font-board text-2xl font-bold text-[#6CE0A3] mt-1 tabular-nums">
              {snapshot.available
                ? snapshot.remainingMinutes === 0
                  ? 'ARRIVED'
                  : formatDuration(snapshot.remainingMinutes)
                : '--'}
            </p>
            <p className="font-mono text-[11px] text-[#B8C7D9] mt-0.5 tabular-nums">
              {snapshot.available
                ? `${snapshot.remainingDistanceKm} km left · ETA ${snapshot.estimatedArrivalTime} IST`
                : 'Distance unavailable'}
            </p>
          </div>

          <div className="p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#E5B52B]">
              Running Status
            </p>
            <p
              className={`font-board text-2xl font-bold mt-1 inline-flex items-center gap-1.5 ${
                !snapshot.available
                  ? 'text-[#B8C7D9]'
                  : snapshot.delayMinutes > 0
                  ? 'text-[#E5B52B]'
                  : 'text-[#6CE0A3]'
              }`}
            >
              {snapshot.available && snapshot.delayMinutes > 0 && (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{snapshot.available ? snapshot.delayStatus.toUpperCase() : 'NO SIGNAL'}</span>
            </p>
            <p className="font-mono text-[11px] text-[#B8C7D9] mt-0.5 tabular-nums">
              {snapshot.available
                ? snapshot.delayMinutes > 0
                  ? `+${snapshot.delayMinutes} min late · ${snapshot.speedKmh} km/h`
                  : `Right time · ${snapshot.speedKmh} km/h est.`
                : 'Unable to read delay'}
            </p>
          </div>
        </div>

        {/* Location Ticker Line */}
        <div className="px-5 py-2.5 bg-[#17365D] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-white">
            <MapPin className="h-3.5 w-3.5 text-[#E5B52B] shrink-0" />
            <span>{snapshot.currentLocationLabel}</span>
          </span>
          <span className="font-mono text-[11px] text-[#E5B52B] uppercase tabular-nums">
            {snapshot.available ? `${snapshot.progressPercent}% Journey Complete` : 'Paused'}
          </span>
        </div>
      </section>

      {/* Route Map + Progress Bar + Simulation Controls */}
      <div className="bg-white border-2 border-[#BFB59E] rounded-[2px] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!snapshot.available}
              onClick={() => setIsPlaying((prev) => !prev)}
              className="h-9 px-3.5 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] disabled:opacity-40 text-white font-display text-sm font-bold uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isPlaying ? 'Pause' : 'Run Simulation'}</span>
            </button>

            <select
              aria-label="Simulation speed"
              value={speedMultiplier}
              onChange={(e) => setSpeedMultiplier(Number(e.target.value))}
              className="h-9 px-2.5 rounded-[2px] border border-[#17365D]/40 bg-[#F9F7F2] text-xs font-semibold text-[#252A30]"
            >
              <option value={5}>5x speed</option>
              <option value={10}>10x speed</option>
              <option value={30}>30x speed</option>
            </select>

            <button
              type="button"
              disabled={!snapshot.available}
              onClick={() => setDelayMinutes((d) => (d === 0 ? 14 : 0))}
              className={`h-9 px-3 rounded-[2px] border text-xs font-bold uppercase tracking-wide cursor-pointer disabled:opacity-40 ${
                delayMinutes > 0
                  ? 'border-[#8C6300] bg-[#FCF4D9] text-[#8C6300]'
                  : 'border-[#BFB59E] bg-[#F4F0E6] text-[#252A30]'
              }`}
            >
              {delayMinutes > 0 ? 'Clear +14m Delay' : 'Simulate +14m Delay'}
            </button>

            <button
              type="button"
              onClick={() => {
                setSimulateFeedOutage(false);
                setIsPlaying(false);
                setElapsedMinutes(0);
                setDelayMinutes(0);
              }}
              aria-label="Restart simulation"
              className="h-9 w-9 rounded-[2px] border border-[#BFB59E] bg-[#F4F0E6] text-[#252A30] hover:border-[#17365D] flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] uppercase text-[#4F5863] mr-1">Jump to:</span>
            {[
              { label: 'Origin', rem: maxDuration },
              { label: '55m (60m alert)', rem: 55 },
              { label: '28m (30m alert)', rem: 28 },
              { label: '8m (10m alert)', rem: 8 },
              { label: 'Arrived', rem: 0 },
            ].map((step) => (
              <button
                key={step.label}
                type="button"
                onClick={() => jumpToMinutesRemaining(step.rem)}
                className="px-2 py-1 rounded-[2px] border border-[#CFC6B4] bg-[#F4F0E6] hover:border-[#17365D] hover:bg-[#FCF4D9] font-mono text-[10px] font-semibold text-[#252A30] cursor-pointer"
              >
                {step.label}
              </button>
            ))}
          </div>
        </div>

        {/* Crisp Flat Railway Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between font-mono text-[11px] font-semibold text-[#252A30] tabular-nums">
            <span>{activeBooking.originCode} DEP</span>
            <span>{snapshot.available ? `${snapshot.progressPercent}%` : '--'}</span>
            <span>{activeBooking.destinationCode} DEST</span>
          </div>
          <div className="h-3 w-full bg-[#EAE4D6] border border-[#BFB59E] rounded-[1px] overflow-hidden">
            <div
              className="h-full bg-[#26734D] transition-all duration-500"
              style={{ width: `${snapshot.available ? snapshot.progressPercent : 0}%` }}
            />
          </div>
        </div>

        <InteractiveRouteMap snapshot={snapshot} />
      </div>

      {/* Station Timetable Sequence */}
      {snapshot.available && (
        <section className="bg-white border-2 border-[#BFB59E] rounded-[2px] overflow-hidden">
          <div className="bg-[#17365D] text-white px-5 py-2.5 border-b-[3px] border-[#E5B52B]">
            <h3 className="font-display text-base font-bold uppercase tracking-wider">
              Station Halt Schedule &amp; Progress
            </h3>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#EAE4D6] text-[#17365D] font-mono text-[11px] uppercase border-b border-[#CFC6B4]">
                <tr>
                  <th className="py-2.5 px-4 text-left">Code</th>
                  <th className="py-2.5 px-4 text-left">Station Name</th>
                  <th className="py-2.5 px-4 text-left">Platform</th>
                  <th className="py-2.5 px-4 text-right">Dist.</th>
                  <th className="py-2.5 px-4 text-right">Sched (IST)</th>
                  <th className="py-2.5 px-4 text-right">Est. (IST)</th>
                  <th className="py-2.5 px-4 text-left">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4D6]">
                {snapshot.stops.map((stop) => {
                  const isPassed = stop.state === 'passed';
                  const isCurrent = stop.state === 'current';
                  const isNext = snapshot.nextStation?.code === stop.code;
                  const stateText = isPassed
                    ? 'Departed'
                    : isCurrent
                    ? 'Current'
                    : isNext
                    ? 'Next Stop'
                    : stop.state === 'destination'
                    ? 'Destination'
                    : 'Upcoming';

                  return (
                    <tr
                      key={stop.code}
                      className={
                        isCurrent || isNext
                          ? 'bg-[#FCF4D9]/70 font-semibold'
                          : isPassed
                          ? 'text-[#4F5863]'
                          : ''
                      }
                    >
                      <td className="py-2.5 px-4">
                        <span className="station-sign px-1.5 py-0.5 text-[11px] rounded-[1px]">
                          {stop.code}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-[#17365D]">{stop.name}</td>
                      <td className="py-2.5 px-4 font-mono text-xs">{stop.platform}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {stop.distanceFromOriginKm} km
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {stop.scheduledTime}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs font-bold text-[#17365D] tabular-nums">
                        {stop.estimatedTime}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] font-bold uppercase">
                        <span
                          className={
                            isCurrent || isNext
                              ? 'text-[#26734D]'
                              : isPassed
                              ? 'text-[#4F5863]'
                              : 'text-[#17365D]'
                          }
                        >
                          {stateText}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <NotificationSettingsCard
        preference={preference}
        alerts={alerts}
        onChangePreference={handleSavePreference}
        onMarkAlertRead={handleMarkRead}
        onResetAlerts={handleResetAlerts}
      />
    </div>
  );
}
