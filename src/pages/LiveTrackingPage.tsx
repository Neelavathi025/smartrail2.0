import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  Clock,
  GitBranch,
  Info,
  MapPin,
  MessageSquareText,
  RefreshCw,
  ShieldAlert,
  TrainFront,
} from 'lucide-react';
import { formatDateDMY, formatDuration } from '../data/seedData';
import { liveTrackingApiService } from '../services/liveTrackingApiService';
import {
  BookingTrackingRecord,
  BookingTrackingSummary,
  DemoJourneyStage,
  JourneyStatus,
  LegTrackingInfo,
  PageRoute,
  PersistedAlertPreferences,
  PersistedSmartAlert,
  SmartAlertThreshold,
  Station,
  UserProfile,
} from '../types/railway';

interface LiveTrackingPageProps {
  user: UserProfile | null;
  stations: Station[];
  initialBookingId?: string;
  onRequireAuth: () => void;
  onNavigate: (route: PageRoute) => void;
  onAskAssistant: (prompt: string) => void;
}

const DEMO_STAGE_OPTIONS: { stage: DemoJourneyStage; label: string; hint: string }[] = [
  { stage: 'scheduled', label: 'Scheduled', hint: 'At origin, before boarding' },
  { stage: 'boarding', label: 'Boarding', hint: 'Platform boarding open' },
  { stage: 'departed', label: 'Departed', hint: 'Cleared origin section' },
  { stage: 'in_transit_55', label: 'In Transit (55m)', hint: 'Triggers 60m alert' },
  { stage: 'approaching_28', label: 'Approaching (28m)', hint: 'Triggers 30m alert' },
  { stage: 'final_approach_8', label: 'Final Approach (8m)', hint: 'Triggers 10m alert' },
  { stage: 'arrived', label: 'Arrived', hint: 'Triggers arrival alert' },
  { stage: 'delayed_18', label: 'Delayed (+18m)', hint: 'Simulated running delay' },
];

const ALERT_OPTIONS: {
  key: SmartAlertThreshold;
  label: string;
  desc: string;
}[] = [
  {
    key: '60',
    label: '60 minutes before destination',
    desc: 'Early notice with estimated arrival time and distance remaining.',
  },
  {
    key: '30',
    label: '30 minutes before destination',
    desc: 'Mid-approach alert including destination platform details.',
  },
  {
    key: '10',
    label: '10 minutes before destination',
    desc: 'Final reminder to collect belongings before alighting.',
  },
  {
    key: 'arrived',
    label: 'At destination arrival',
    desc: 'Confirmation notice when the train reaches its destination.',
  },
];

function journeyStatusStyle(status: JourneyStatus): string {
  switch (status) {
    case 'Arrived':
    case 'Departed':
    case 'In Transit':
      return 'bg-[#E6F2EB] text-[#1C573A] border-[#26734D]';
    case 'Approaching Station':
    case 'Boarding':
      return 'bg-[#FCF4D9] text-[#8C6300] border-[#E5B52B]';
    case 'Delayed':
      return 'bg-[#FDF0DB] text-[#9A4E00] border-[#D97706]';
    case 'Cancelled':
      return 'bg-[#FBEAEA] text-[#9B2C2C] border-[#9B2C2C]';
    case 'Scheduled':
    default:
      return 'bg-[#EAEFF5] text-[#17365D] border-[#17365D]';
  }
}

function stationDisplay(code: string, stations: Station[]): string {
  const found = stations.find((s) => s.code === code);
  return found ? `${found.name} (${found.code})` : code;
}

function triggerBrowserNotification(alert: PersistedSmartAlert): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(`SmartRail · ${alert.title}`, {
      body: `${alert.message} (Simulated Demo Alert)`,
      tag: alert.dedupeKey,
    });
  } catch {
    // Ignore browser notification errors in restricted contexts
  }
}

function readNotificationPermission(): 'granted' | 'denied' | 'default' | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export function LiveTrackingPage({
  user,
  stations,
  initialBookingId,
  onRequireAuth,
  onNavigate,
  onAskAssistant,
}: LiveTrackingPageProps) {
  const [summaries, setSummaries] = useState<BookingTrackingSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>(initialBookingId || '');
  const [tracking, setTracking] = useState<BookingTrackingRecord | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [updatingStage, setUpdatingStage] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastAlert, setToastAlert] = useState<PersistedSmartAlert | null>(null);
  const [browserPerm, setBrowserPerm] = useState<'granted' | 'denied' | 'default' | 'unsupported'>(
    () => readNotificationPermission()
  );

  const loadBookingsList = useCallback(async () => {
    if (!user) return;
    setLoadingList(true);
    setErrorMsg('');
    try {
      const res = await liveTrackingApiService.listMyTrackableBookings(user);
      if (!res.ok) {
        setErrorMsg(res.error || 'Unable to load your bookings.');
        setSummaries([]);
        return;
      }
      setSummaries(res.bookings);
      setSelectedId((prev) => {
        if (initialBookingId && res.bookings.some((b) => b.bookingId === initialBookingId)) {
          return initialBookingId;
        }
        if (prev && res.bookings.some((b) => b.bookingId === prev)) {
          return prev;
        }
        const firstActive = res.bookings.find(
          (b) =>
            b.bookingStatus === 'Confirmed' ||
            b.bookingStatus === 'RAC' ||
            b.bookingStatus === 'Waitlisted'
        );
        return firstActive?.bookingId || res.bookings[0]?.bookingId || '';
      });
    } finally {
      setLoadingList(false);
    }
  }, [user, initialBookingId]);

  const loadTrackingDetail = useCallback(
    async (bookingId: string) => {
      if (!user || !bookingId) {
        setTracking(null);
        return;
      }
      setLoadingDetail(true);
      setErrorMsg('');
      try {
        const res = await liveTrackingApiService.fetchBookingTracking(bookingId, user);
        if (!res.ok || !res.tracking) {
          setErrorMsg(res.error || 'Could not load journey tracking details.');
          setTracking(null);
          return;
        }
        setTracking(res.tracking);
      } finally {
        setLoadingDetail(false);
      }
    },
    [user]
  );

  useEffect(() => {
    if (user) {
      void loadBookingsList();
    } else {
      setSummaries([]);
      setTracking(null);
      setSelectedId('');
    }
  }, [user?.id, loadBookingsList]);

  useEffect(() => {
    if (selectedId && user) {
      void loadTrackingDetail(selectedId);
    }
  }, [selectedId, user?.id, loadTrackingDetail]);

  const activeBookings = useMemo(
    () =>
      summaries.filter(
        (b) =>
          b.bookingStatus === 'Confirmed' ||
          b.bookingStatus === 'RAC' ||
          b.bookingStatus === 'Waitlisted'
      ),
    [summaries]
  );
  const completedBookings = useMemo(
    () => summaries.filter((b) => b.bookingStatus === 'Completed'),
    [summaries]
  );
  const cancelledBookings = useMemo(
    () => summaries.filter((b) => b.bookingStatus === 'Cancelled'),
    [summaries]
  );

  const handleStageChange = async (stage: DemoJourneyStage) => {
    if (!user || !tracking || updatingStage) return;
    setUpdatingStage(true);
    setErrorMsg('');
    try {
      const res = await liveTrackingApiService.setDemoStage(tracking.booking.id, stage, user);
      if (!res.ok || !res.tracking) {
        setErrorMsg(res.error || 'Could not update journey status.');
        return;
      }
      setTracking(res.tracking);
      setSummaries((prev) =>
        prev.map((s) =>
          s.bookingId === res.tracking!.booking.id
            ? { ...s, journeyStatus: res.tracking!.journeyStatus }
            : s
        )
      );
      if (res.createdAlerts && res.createdAlerts.length > 0) {
        const newest = res.createdAlerts[0];
        setToastAlert(newest);
        if (res.tracking.alertPreferences.browserNotificationsEnabled) {
          triggerBrowserNotification(newest);
        }
      }
    } finally {
      setUpdatingStage(false);
    }
  };

  const handleUpdatePrefs = async (
    patch: Partial<{
      enabled: boolean;
      alerts: Partial<Record<SmartAlertThreshold, boolean>>;
      browserNotificationsEnabled: boolean;
    }>
  ) => {
    if (!user || !tracking) return;
    const res = await liveTrackingApiService.saveAlertPreferences(
      tracking.booking.id,
      patch,
      user
    );
    if (res.ok && res.preferences) {
      setTracking((prev) =>
        prev
          ? {
              ...prev,
              alertPreferences: res.preferences as PersistedAlertPreferences,
              alerts: res.alerts || prev.alerts,
            }
          : prev
      );
      if (res.createdAlerts && res.createdAlerts.length > 0) {
        setToastAlert(res.createdAlerts[0]);
      }
    }
  };

  const handleRequestBrowserPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPerm('unsupported');
      return;
    }
    const result = await Notification.requestPermission();
    setBrowserPerm(result);
    if (result === 'granted') {
      await handleUpdatePrefs({ browserNotificationsEnabled: true });
    }
  };

  const handleAcknowledge = async (alertId: string) => {
    if (!user || !tracking) return;
    const res = await liveTrackingApiService.acknowledgeAlert(tracking.booking.id, alertId, user);
    if (res.ok && res.alerts) {
      setTracking((prev) => (prev ? { ...prev, alerts: res.alerts! } : prev));
      if (toastAlert?.id === alertId) setToastAlert(null);
    }
  };

  const handleResetAlerts = async () => {
    if (!user || !tracking) return;
    const res = await liveTrackingApiService.resetAlerts(tracking.booking.id, user);
    if (res.ok) {
      setTracking((prev) => (prev ? { ...prev, alerts: [] } : prev));
      setToastAlert(null);
    }
  };

  const renderLegRoute = (leg: LegTrackingInfo, totalLegs: number) => (
    <div key={`${leg.trainNumber}-${leg.legIndex}`} className="space-y-4">
      <section className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
        {/* Leg Header */}
        <div className="bg-[#17365D] border-b-[3px] border-[#E5B52B] px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#E5B52B]">
              {totalLegs > 1 ? `Leg ${leg.legIndex + 1} of ${totalLegs} · ` : ''}
              {leg.corridorName}
            </p>
            <h3 className="font-board text-xl sm:text-2xl font-bold uppercase tracking-[0.03em] mt-0.5">
              {leg.trainNumber} · {leg.trainName}
            </h3>
            <p className="font-mono text-[11px] text-[#EAE4D6] tabular-nums mt-0.5">
              {leg.originCode} {leg.departureTime} IST → {leg.destinationCode}{' '}
              {leg.scheduledArrivalTime} IST · {leg.classType} · Coach {leg.coach} · Seat{' '}
              {leg.seats}
            </p>
          </div>

          <span
            className={`px-2.5 py-1 rounded-[2px] border font-board text-xs font-bold uppercase tracking-[0.06em] shrink-0 ${journeyStatusStyle(
              leg.status
            )}`}
          >
            {leg.status}
          </span>
        </div>

        {/* Status Summary Line */}
        <div className="px-5 py-2.5 bg-[#F9F7F2] border-b border-[#CFC6B4] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#17365D]">
            <MapPin className="h-3.5 w-3.5 text-[#26734D] shrink-0" />
            <span>{leg.statusSummary}</span>
          </span>
          {leg.trackingAvailable && (
            <span className="font-mono text-[11px] font-bold text-[#4F5863] tabular-nums">
              {leg.progressPercent}% complete · {leg.remainingDistanceKm} km left
            </span>
          )}
        </div>

        {/* Flat progress strip */}
        {leg.trackingAvailable && leg.status !== 'Cancelled' && (
          <div className="h-2 w-full bg-[#EAE4D6]">
            <div
              className={`h-full transition-all duration-300 ${
                leg.status === 'Delayed' ? 'bg-[#D97706]' : 'bg-[#26734D]'
              }`}
              style={{ width: `${leg.progressPercent}%` }}
            />
          </div>
        )}

        {/* Unavailable leg fallback */}
        {!leg.trackingAvailable ? (
          <div className="p-8 text-center space-y-2">
            <ShieldAlert className="h-7 w-7 text-[#8C6300] mx-auto" />
            <p className="font-board text-lg font-bold uppercase text-[#17365D]">
              Tracking Data Not Available
            </p>
            <p className="text-xs text-[#4F5863] max-w-md mx-auto">
              {leg.unavailableReason ||
                'No predefined station route sequence is configured for this train service.'}
            </p>
          </div>
        ) : (
          /* Railway-Style Route Line Visualization */
          <div className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-4 mb-5 font-mono text-[10px] uppercase text-[#4F5863]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-[#26734D] border border-[#1C573A]" />
                <span>Completed Station</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-[2px] bg-[#E5B52B] border-2 border-[#17365D]" />
                <span>Current / Last Reported</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-white border-2 border-[#17365D]" />
                <span>Upcoming</span>
              </span>
            </div>

            <ol className="relative" aria-label={`Route line for train ${leg.trainNumber}`}>
              {leg.stops.map((stop, idx) => {
                const isFirst = idx === 0;
                const isLast = idx === leg.stops.length - 1;
                const isCompleted = stop.state === 'completed';
                const isCurrent = stop.state === 'current';
                const isDest = stop.state === 'destination';
                const lineCompleted = isCompleted || (isCurrent && !isFirst);

                return (
                  <li
                    key={`${leg.trainNumber}-${stop.code}`}
                    className={`relative flex gap-4 pb-5 last:pb-0 ${
                      isCurrent ? 'bg-[#FCF4D9]/65 -mx-3 px-3 py-2.5 rounded-[2px] border border-[#E5B52B]' : ''
                    }`}
                  >
                    {/* Track column */}
                    <div className="relative flex flex-col items-center w-6 shrink-0">
                      {!isLast && (
                        <div
                          className={`absolute top-5 bottom-[-20px] w-[3px] ${
                            leg.status === 'Cancelled'
                              ? 'border-l-2 border-dashed border-[#9B2C2C]/40'
                              : isCompleted
                              ? 'bg-[#26734D]'
                              : 'border-l-2 border-dashed border-[#17365D]/40'
                          }`}
                        />
                      )}
                      <span
                        className={`relative z-10 mt-1 flex items-center justify-center ${
                          isCurrent
                            ? 'h-5 w-5 rounded-[2px] bg-[#E5B52B] border-2 border-[#17365D]'
                            : isCompleted || (isDest && leg.status === 'Arrived')
                            ? 'h-4 w-4 rounded-full bg-[#26734D] border-2 border-[#1C573A]'
                            : isDest
                            ? 'h-4 w-4 rounded-full bg-[#17365D] border-2 border-[#17365D]'
                            : 'h-3.5 w-3.5 rounded-full bg-white border-2 border-[#17365D]'
                        }`}
                        aria-hidden="true"
                      >
                        {isCurrent && <span className="h-1.5 w-1.5 rounded-full bg-[#17365D]" />}
                        {!isCurrent && (isCompleted || (isDest && leg.status === 'Arrived')) && (
                          <Check className="h-2.5 w-2.5 text-white" />
                        )}
                      </span>
                    </div>

                    {/* Station Details */}
                    <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                      <div className="sm:col-span-6 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-1.5 py-0.5 font-mono text-[10px] font-bold rounded-[2px] border ${
                              isCurrent
                                ? 'bg-[#E5B52B] border-[#17365D] text-[#17365D]'
                                : isCompleted || lineCompleted
                                ? 'bg-[#E6F2EB] border-[#26734D] text-[#1C573A]'
                                : 'bg-[#F4F0E6] border-[#BFB59E] text-[#17365D]'
                            }`}
                          >
                            {stop.code}
                          </span>
                          <span className="font-semibold text-sm text-[#17365D]">
                            {stop.name}
                          </span>
                          {isFirst && (
                            <span className="font-mono text-[9px] font-bold uppercase px-1.5 py-0.5 bg-[#EAEFF5] text-[#17365D] rounded-[2px]">
                              Start
                            </span>
                          )}
                          {isLast && (
                            <span className="font-mono text-[9px] font-bold uppercase px-1.5 py-0.5 bg-[#E6F2EB] text-[#1C573A] rounded-[2px]">
                              Destination
                            </span>
                          )}
                          {isCurrent && (
                            <span className="font-mono text-[9px] font-bold uppercase px-1.5 py-0.5 bg-[#17365D] text-[#E5B52B] rounded-[2px]">
                              {leg.status === 'Scheduled' || leg.status === 'Boarding'
                                ? leg.status
                                : 'Current / Last Reported'}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#4F5863] mt-0.5 font-mono tabular-nums">
                          {stop.city} · {stop.platform} · {stop.distanceFromOriginKm} km
                          {stop.haltMinutes > 0 ? ` · ${stop.haltMinutes}m halt` : ''}
                        </p>
                      </div>

                      {/* Scheduled Arrival & Departure IST */}
                      <div className="sm:col-span-6 grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums sm:text-right">
                        <div>
                          <span className="block text-[9px] uppercase text-[#4F5863]">
                            Sched. Arrival (IST)
                          </span>
                          <span className="font-bold text-[#17365D]">{stop.scheduledArrival}</span>
                          {leg.delayMinutes > 0 && stop.scheduledArrival !== 'Origin' && (
                            <span className="block text-[10px] text-[#9A4E00]">
                              Est. {stop.estimatedArrival}
                            </span>
                          )}
                        </div>
                        <div>
                          <span className="block text-[9px] uppercase text-[#4F5863]">
                            Sched. Departure (IST)
                          </span>
                          <span className="font-bold text-[#17365D]">{stop.scheduledDeparture}</span>
                          {leg.delayMinutes > 0 && stop.scheduledDeparture !== 'Terminus' && (
                            <span className="block text-[10px] text-[#9A4E00]">
                              Est. {stop.estimatedDeparture}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </section>

      {/* Connecting Journey Interchange Station Block */}
      {leg.interchangeAfter && (
        <div className="bg-[#FCF4D9] border-2 border-[#E5B52B] rounded-[2px] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <GitBranch className="h-4 w-4 text-[#8C6300] shrink-0 mt-0.5" />
            <div>
              <p className="font-board text-base font-bold uppercase tracking-wide text-[#8C6300]">
                Interchange Station: {stationDisplay(leg.interchangeAfter.stationCode, stations)}
              </p>
              <p className="text-xs text-[#252A30] mt-0.5">
                Transfer between Leg {leg.legIndex + 1} and Leg {leg.legIndex + 2}. Verify next departure platform on station display boards.
              </p>
            </div>
          </div>
          <div className="font-mono text-xs text-[#17365D] font-bold tabular-nums sm:text-right shrink-0">
            <p>
              Arr {leg.interchangeAfter.arrivalTime} · Dep {leg.interchangeAfter.departureTime} IST
            </p>
            <p className="text-[11px] text-[#8C6300]">
              Transfer Wait: {formatDuration(leg.interchangeAfter.waitMinutes)}
            </p>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <main className="min-h-[calc(100vh-140px)] bg-[#F4F0E6] text-[#252A30] py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-[1220px] mx-auto space-y-6">
        {/* Page Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b-2 border-[#17365D] pb-4">
          <div>
            <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#8C6300]">
              SmartRail 2.0 · /live-tracking
            </p>
            <h1 className="font-board text-3xl sm:text-4xl font-bold uppercase tracking-[0.02em] text-[#17365D] mt-0.5">
              Live Journey Tracking &amp; Smart Stop Alerts
            </h1>
            <p className="text-sm text-[#4F5863] mt-1">
              Track your booked direct and connecting Indian railway journeys and configure destination alerts.
            </p>
          </div>
          {user && (
            <button
              type="button"
              disabled={loadingList || loadingDetail}
              onClick={() => {
                void loadBookingsList();
                if (selectedId) void loadTrackingDetail(selectedId);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[2px] border border-[#17365D] bg-white hover:bg-[#FCF4D9] disabled:opacity-50 text-[#17365D] font-board text-xs font-bold uppercase tracking-[0.06em] self-start cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingList || loadingDetail ? 'animate-spin' : ''}`}
              />
              <span>Refresh Status</span>
            </button>
          )}
        </div>

        {/* Always-Visible Data Source Limitation Banner */}
        <div className="bg-[#FCF4D9] border-2 border-[#E5B52B] rounded-[2px] px-4 py-3 flex items-start gap-2.5 text-xs text-[#252A30]">
          <Info className="h-4 w-4 text-[#8C6300] shrink-0 mt-0.5" />
          <p>
            <strong>Demonstration Tracking Mode:</strong> No authorised live Indian Railway GPS or NTES data provider is connected. All train statuses, station times, and route updates shown here come from <strong>predefined simulated backend records</strong> and are not live railway GPS coordinates.
          </p>
        </div>

        {/* Guest Auth Gate */}
        {!user && (
          <section className="bg-white rounded-[2px] border-2 border-[#17365D] p-10 text-center space-y-4">
            <TrainFront className="h-10 w-10 text-[#17365D] mx-auto" />
            <h2 className="font-board text-2xl font-bold uppercase text-[#17365D]">
              Sign In to Track Your Booked Journeys
            </h2>
            <p className="text-sm text-[#4F5863] max-w-lg mx-auto">
              For passenger privacy, live journey tracking and smart stop alerts are strictly scoped to your own SmartRail booking records.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-6 py-2.5 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] text-white font-board text-sm font-bold uppercase tracking-[0.06em] cursor-pointer"
              >
                Login / Register
              </button>
              <button
                type="button"
                onClick={() => onNavigate('explore')}
                className="px-6 py-2.5 rounded-[2px] border border-[#17365D] bg-white hover:bg-[#EAEFF5] text-[#17365D] font-board text-sm font-bold uppercase tracking-[0.06em] cursor-pointer"
              >
                Explore Trains
              </button>
            </div>
          </section>
        )}

        {/* Authenticated Content */}
        {user && errorMsg && (
          <div className="bg-[#FBEAEA] border-2 border-[#9B2C2C] rounded-[2px] p-4 text-xs sm:text-sm text-[#9B2C2C] flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {user && !loadingList && summaries.length === 0 && (
          <section className="bg-white rounded-[2px] border-2 border-[#17365D] p-10 text-center space-y-3">
            <TrainFront className="h-8 w-8 text-[#4F5863] mx-auto" />
            <h2 className="font-board text-2xl font-bold uppercase text-[#17365D]">
              No Bookings Found Under Your Account
            </h2>
            <p className="text-sm text-[#4F5863] max-w-md mx-auto">
              Book a direct or connecting Indian railway journey to unlock route tracking and configurable smart stop alerts.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="mt-2 px-5 py-2.5 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] text-white font-board text-sm font-bold uppercase tracking-[0.06em] cursor-pointer"
            >
              Search &amp; Book Trains
            </button>
          </section>
        )}

        {user && summaries.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Selector Column: Passenger Bookings */}
            <aside className="lg:col-span-4 space-y-4">
              <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
                <div className="bg-[#17365D] border-b-[3px] border-[#E5B52B] px-4 py-3 text-white">
                  <h2 className="font-board text-lg font-bold uppercase tracking-[0.04em]">
                    Your Booked Journeys
                  </h2>
                  <p className="font-mono text-[10px] text-[#E5B52B]">
                    Select a booking to inspect route &amp; alerts
                  </p>
                </div>

                <div className="p-3 space-y-4 max-h-[680px] overflow-y-auto">
                  {/* Confirmed / Active */}
                  <div className="space-y-2">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#26734D] px-1">
                      Confirmed &amp; Active ({activeBookings.length})
                    </p>
                    {activeBookings.length === 0 ? (
                      <p className="text-xs text-[#4F5863] px-1">No active bookings.</p>
                    ) : (
                      activeBookings.map((b) => {
                        const selected = selectedId === b.bookingId;
                        return (
                          <button
                            key={b.bookingId}
                            type="button"
                            onClick={() => setSelectedId(b.bookingId)}
                            className={`w-full text-left p-3 rounded-[2px] border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#FCF4D9] border-[#17365D] border-l-4 border-l-[#17365D]'
                                : 'bg-[#F9F7F2] border-[#CFC6B4] hover:border-[#17365D]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] font-bold text-[#17365D] tabular-nums">
                                PNR {b.pnr}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded-[2px] border font-mono text-[9px] font-bold uppercase ${journeyStatusStyle(
                                  b.journeyStatus
                                )}`}
                              >
                                {b.journeyStatus}
                              </span>
                            </div>
                            <p className="font-board text-base font-bold text-[#17365D] uppercase mt-1 truncate">
                              {b.trainNumber} · {b.trainName}
                            </p>
                            <p className="font-mono text-[11px] text-[#4F5863] mt-0.5 flex items-center gap-1 tabular-nums">
                              <span>{b.originCode}</span>
                              <ArrowRight className="h-3 w-3" />
                              <span>{b.destinationCode}</span>
                              <span>· {formatDateDMY(b.journeyDate)}</span>
                            </p>
                            {b.journeyType === 'connecting' && (
                              <span className="inline-flex items-center gap-1 mt-1 font-mono text-[10px] font-bold text-[#8C6300]">
                                <GitBranch className="h-3 w-3" />
                                Connecting ({b.legsCount} legs)
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Completed */}
                  {completedBookings.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-[#EAE4D6]">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#17365D] px-1">
                        Completed Journeys ({completedBookings.length})
                      </p>
                      {completedBookings.map((b) => (
                        <button
                          key={b.bookingId}
                          type="button"
                          onClick={() => setSelectedId(b.bookingId)}
                          className={`w-full text-left p-2.5 rounded-[2px] border text-xs cursor-pointer ${
                            selectedId === b.bookingId
                              ? 'bg-[#EAEFF5] border-[#17365D] border-l-4'
                              : 'bg-white border-[#CFC6B4] hover:border-[#17365D]'
                          }`}
                        >
                          <div className="flex justify-between gap-2 font-mono text-[10px]">
                            <span className="font-bold text-[#17365D]">PNR {b.pnr}</span>
                            <span className="text-[#26734D] font-bold">ARRIVED</span>
                          </div>
                          <p className="font-semibold text-[#252A30] truncate mt-0.5">
                            {b.trainNumber} · {b.originCode} → {b.destinationCode}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Cancelled */}
                  {cancelledBookings.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-[#EAE4D6]">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#9B2C2C] px-1">
                        Cancelled Bookings ({cancelledBookings.length})
                      </p>
                      {cancelledBookings.map((b) => (
                        <button
                          key={b.bookingId}
                          type="button"
                          onClick={() => setSelectedId(b.bookingId)}
                          className={`w-full text-left p-2.5 rounded-[2px] border text-xs cursor-pointer ${
                            selectedId === b.bookingId
                              ? 'bg-[#FBEAEA] border-[#9B2C2C] border-l-4'
                              : 'bg-white border-[#CFC6B4] hover:border-[#9B2C2C]'
                          }`}
                        >
                          <div className="flex justify-between gap-2 font-mono text-[10px]">
                            <span className="font-bold text-[#9B2C2C]">PNR {b.pnr}</span>
                            <span className="text-[#9B2C2C] font-bold">CANCELLED</span>
                          </div>
                          <p className="font-semibold text-[#4F5863] truncate mt-0.5">
                            {b.trainNumber} · {b.originCode} → {b.destinationCode}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </aside>

            {/* Right Column: Live Tracking Board, Route Visualization & Smart Stop Alerts */}
            <div className="lg:col-span-8 space-y-6 min-w-0">
              {loadingDetail && (
                <div className="bg-white border border-[#BFB59E] rounded-[2px] p-8 text-center text-sm text-[#4F5863]">
                  Loading journey tracking record from server...
                </div>
              )}

              {!loadingDetail && tracking && (
                <>
                  {/* Newly Triggered In-App Alert Toast */}
                  {toastAlert && (
                    <div
                      role="status"
                      className="bg-[#252A30] text-white border-l-4 border-[#E5B52B] rounded-[2px] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-mono text-[10px] font-bold uppercase text-[#E5B52B]">
                          Smart Stop Alert · Train {toastAlert.trainNumber} (Simulated)
                        </p>
                        <p className="font-board text-lg font-bold uppercase mt-0.5">
                          {toastAlert.title}
                        </p>
                        <p className="text-xs text-[#EAE4D6] mt-0.5">{toastAlert.message}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleAcknowledge(toastAlert.id)}
                        className="px-4 py-2 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] text-white font-board text-xs font-bold uppercase tracking-wider shrink-0 cursor-pointer"
                      >
                        Acknowledge
                      </button>
                    </div>
                  )}

                  {/* Station Information Summary Board */}
                  <section className="bg-[#252A30] text-[#F4F0E6] border-2 border-[#1A1D21] rounded-[2px] overflow-hidden">
                    <div className="bg-[#1A1E23] px-5 py-3.5 border-b-2 border-[#E5B52B] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="bg-[#E5B52B] text-[#1A1D21] font-board text-lg font-extrabold px-2.5 py-0.5 rounded-[1px]">
                          {tracking.booking.trainNumber}
                        </span>
                        <div>
                          <h2 className="font-board text-xl sm:text-2xl font-bold uppercase tracking-wide text-white leading-none">
                            {tracking.booking.trainName}
                          </h2>
                          <p className="font-mono text-[10px] text-[#CFC6B4] mt-1">
                            Data Source: {tracking.dataSourceLabel}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-3 py-1 rounded-[2px] border font-board text-sm font-bold uppercase tracking-[0.06em] ${journeyStatusStyle(
                          tracking.journeyStatus
                        )}`}
                      >
                        {tracking.journeyStatus}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 text-xs">
                      <div className="p-4">
                        <p className="font-mono text-[10px] uppercase text-[#E5B52B]">
                          Boarding Station
                        </p>
                        <p className="font-board text-lg font-bold text-white mt-0.5 truncate">
                          {stationDisplay(
                            tracking.booking.boardingStationCode || tracking.booking.originCode,
                            stations
                          )}
                        </p>
                        <p className="font-mono text-[11px] text-[#CFC6B4] mt-0.5 tabular-nums">
                          Dep {tracking.booking.departureTime} IST
                        </p>
                      </div>
                      <div className="p-4">
                        <p className="font-mono text-[10px] uppercase text-[#E5B52B]">
                          Destination
                        </p>
                        <p className="font-board text-lg font-bold text-white mt-0.5 truncate">
                          {stationDisplay(tracking.booking.destinationCode, stations)}
                        </p>
                        <p className="font-mono text-[11px] text-[#CFC6B4] mt-0.5 tabular-nums">
                          Sched Arr {tracking.booking.arrivalTime} IST
                        </p>
                      </div>
                      <div className="p-4">
                        <p className="font-mono text-[10px] uppercase text-[#E5B52B]">
                          Journey Date
                        </p>
                        <p className="font-mono text-base font-bold text-white mt-1 tabular-nums">
                          {formatDateDMY(tracking.booking.journeyDate)}
                        </p>
                        <p className="font-mono text-[11px] text-[#CFC6B4] mt-0.5">
                          PNR {tracking.booking.pnr}
                        </p>
                      </div>
                      <div className="p-4">
                        <p className="font-mono text-[10px] uppercase text-[#E5B52B]">
                          Overall Progress
                        </p>
                        <p className="font-board text-2xl font-bold text-[#6CE0A3] mt-0.5 tabular-nums">
                          {tracking.journeyStatus === 'Cancelled'
                            ? 'CANCELLED'
                            : `${tracking.overallProgressPercent}%`}
                        </p>
                        <p className="font-mono text-[11px] text-[#CFC6B4] mt-0.5 tabular-nums">
                          {tracking.delayMinutes > 0
                            ? `+${tracking.delayMinutes}m delay`
                            : tracking.overallRemainingMinutes > 0
                            ? `${formatDuration(tracking.overallRemainingMinutes)} est. left`
                            : tracking.journeyStatus === 'Cancelled'
                            ? 'Not operating'
                            : 'Journey complete'}
                        </p>
                      </div>
                    </div>

                    <div className="px-5 py-2.5 bg-[#17365D] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-[#EAE4D6]">
                        <Clock className="h-3.5 w-3.5 text-[#E5B52B]" />
                        <span>
                          Booking Status: <strong>{tracking.booking.status}</strong> · Coach{' '}
                          {tracking.booking.coach} · Seat {tracking.booking.seats}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onAskAssistant(
                            `Where is my train ${tracking.booking.trainNumber} (PNR ${tracking.booking.pnr}) and what is my delay status?`
                          )
                        }
                        className="inline-flex items-center gap-1.5 text-[#E5B52B] hover:underline font-semibold cursor-pointer"
                      >
                        <MessageSquareText className="h-3.5 w-3.5" />
                        <span>Ask Enquiry Desk</span>
                      </button>
                    </div>
                  </section>

                  {/* Predefined Demonstration Status Selector (active trackable journeys only) */}
                  {tracking.trackingAvailable &&
                    tracking.booking.status !== 'Cancelled' &&
                    tracking.booking.status !== 'Completed' && (
                      <section className="bg-white rounded-[2px] border border-[#BFB59E] p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#8C6300]">
                            Predefined Demonstration Updates (Deterministic Backend States)
                          </p>
                          <span className="font-mono text-[10px] text-[#4F5863]">
                            No random movement
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {DEMO_STAGE_OPTIONS.map((opt) => {
                            const active =
                              tracking.activeStage === opt.stage ||
                              (tracking.activeStage === 'default' &&
                                ((opt.stage === 'in_transit_55' &&
                                  tracking.journeyStatus === 'In Transit') ||
                                  (opt.stage === 'delayed_18' &&
                                    tracking.journeyStatus === 'Delayed')));
                            return (
                              <button
                                key={opt.stage}
                                type="button"
                                disabled={updatingStage}
                                title={opt.hint}
                                onClick={() => void handleStageChange(opt.stage)}
                                className={`px-2.5 py-1.5 rounded-[2px] border font-mono text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                                  active
                                    ? 'bg-[#17365D] text-[#E5B52B] border-[#17365D]'
                                    : 'bg-[#F9F7F2] text-[#252A30] border-[#CFC6B4] hover:border-[#17365D] hover:bg-[#FCF4D9]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    )}

                  {/* Cancelled / Completed Notice */}
                  {tracking.booking.status === 'Cancelled' && (
                    <div className="bg-[#FBEAEA] border-2 border-[#9B2C2C] rounded-[2px] p-4 text-xs sm:text-sm text-[#6E2626]">
                      <strong className="text-[#9B2C2C]">Booking Cancelled:</strong> This reservation was cancelled, so live route updates and destination stop alerts are disabled.
                    </div>
                  )}
                  {tracking.booking.status === 'Completed' && (
                    <div className="bg-[#E6F2EB] border-2 border-[#26734D] rounded-[2px] p-4 text-xs sm:text-sm text-[#1C573A] flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>
                        <strong>Journey Completed:</strong> This booking is marked as completed in your SmartRail history. All stations along the route are shown below.
                      </span>
                    </div>
                  )}

                  {/* Route Visualization for Direct OR Connecting Journey Legs */}
                  <div className="space-y-4">
                    {tracking.legs.map((leg) => renderLegRoute(leg, tracking.legs.length))}
                  </div>

                  {/* Smart Stop Alerts Panel (Backend-Persisted & Deduplicated) */}
                  <section className="grid grid-cols-1 md:grid-cols-12 gap-5">
                    <div className="md:col-span-7 bg-white rounded-[2px] border-2 border-[#BFB59E] p-5 space-y-4">
                      <div className="flex items-start justify-between gap-3 border-b-2 border-[#17365D] pb-3">
                        <div>
                          <h3 className="font-board text-xl font-bold uppercase text-[#17365D]">
                            Smart Stop Alerts
                          </h3>
                          <p className="text-xs text-[#4F5863]">
                            Saved on the backend per booking. Duplicate alerts are automatically prevented.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleUpdatePrefs({ enabled: !tracking.alertPreferences.enabled })
                          }
                          aria-pressed={tracking.alertPreferences.enabled}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border font-board text-xs font-bold uppercase tracking-wider shrink-0 cursor-pointer ${
                            tracking.alertPreferences.enabled
                              ? 'bg-[#26734D] text-white border-[#1C573A]'
                              : 'bg-[#EAE4D6] text-[#252A30] border-[#BFB59E]'
                          }`}
                        >
                          {tracking.alertPreferences.enabled ? (
                            <>
                              <Bell className="h-3.5 w-3.5" />
                              <span>On</span>
                            </>
                          ) : (
                            <>
                              <BellOff className="h-3.5 w-3.5" />
                              <span>Off</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="divide-y divide-[#EAE4D6]">
                        {ALERT_OPTIONS.map((opt) => (
                          <label
                            key={opt.key}
                            className={`py-3 flex items-center justify-between gap-4 ${
                              tracking.alertPreferences.enabled
                                ? 'cursor-pointer'
                                : 'opacity-50 cursor-not-allowed'
                            }`}
                          >
                            <div>
                              <p className="text-sm font-semibold text-[#17365D]">{opt.label}</p>
                              <p className="text-xs text-[#4F5863]">{opt.desc}</p>
                            </div>
                            <input
                              type="checkbox"
                              disabled={!tracking.alertPreferences.enabled}
                              checked={
                                tracking.alertPreferences.enabled &&
                                tracking.alertPreferences.alerts[opt.key]
                              }
                              onChange={() =>
                                void handleUpdatePrefs({
                                  alerts: {
                                    [opt.key]: !tracking.alertPreferences.alerts[opt.key],
                                  },
                                })
                              }
                              className="h-4 w-4 accent-[#26734D] shrink-0 cursor-pointer"
                            />
                          </label>
                        ))}
                      </div>

                      {/* Browser notification permission */}
                      <div className="pt-3 border-t border-dashed border-[#CFC6B4] flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-[#4F5863]">
                          Browser Notifications:{' '}
                          <strong className="uppercase font-mono text-[#17365D]">
                            {browserPerm}
                          </strong>
                        </span>
                        {browserPerm === 'default' && (
                          <button
                            type="button"
                            onClick={() => void handleRequestBrowserPermission()}
                            className="px-3 py-1 rounded-[2px] border border-[#17365D] bg-[#F9F7F2] hover:bg-[#FCF4D9] font-board text-xs font-bold uppercase text-[#17365D] cursor-pointer"
                          >
                            Enable Browser Alerts
                          </button>
                        )}
                        {browserPerm === 'denied' && (
                          <span className="text-[11px] text-[#9B2C2C]">
                            Blocked in browser settings (in-app alerts remain active).
                          </span>
                        )}
                        {browserPerm === 'unsupported' && (
                          <span className="text-[11px] text-[#4F5863]">
                            Not supported here (in-app alerts remain active).
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Persisted Triggered Alert Log */}
                    <div className="md:col-span-5 bg-white rounded-[2px] border-2 border-[#BFB59E] p-5 flex flex-col">
                      <div className="flex items-center justify-between gap-2 border-b-2 border-[#17365D] pb-3">
                        <div>
                          <h3 className="font-board text-xl font-bold uppercase text-[#17365D]">
                            Alert History
                          </h3>
                          <p className="font-mono text-[10px] text-[#4F5863]">
                            {tracking.alerts.length} recorded (deduplicated)
                          </p>
                        </div>
                        {tracking.alerts.length > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleResetAlerts()}
                            className="font-mono text-[10px] font-bold uppercase text-[#17365D] underline cursor-pointer"
                          >
                            Reset Log
                          </button>
                        )}
                      </div>

                      {tracking.alerts.length === 0 ? (
                        <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
                          <Bell className="h-6 w-6 text-[#BFB59E] mb-2" />
                          <p className="text-sm font-semibold text-[#17365D]">No alerts fired yet</p>
                          <p className="text-xs text-[#4F5863] mt-1 max-w-[220px]">
                            Select a predefined update stage (55m, 28m, 8m, or Arrived) to test stop reminders.
                          </p>
                        </div>
                      ) : (
                        <div className="mt-3 space-y-2.5 overflow-y-auto max-h-[280px] pr-1">
                          {tracking.alerts.map((alert) => (
                            <div
                              key={alert.id}
                              className={`p-3 rounded-[2px] border ${
                                alert.acknowledged
                                  ? 'bg-[#F4F0E6] border-[#CFC6B4]'
                                  : 'bg-[#FCF4D9] border-[#E5B52B]'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-xs font-bold uppercase text-[#17365D]">
                                  {alert.title}
                                </p>
                                <span className="font-mono text-[10px] text-[#4F5863] shrink-0">
                                  {alert.triggeredAt}
                                </span>
                              </div>
                              <p className="text-xs text-[#252A30] mt-1">{alert.message}</p>
                              {!alert.acknowledged && (
                                <button
                                  type="button"
                                  onClick={() => void handleAcknowledge(alert.id)}
                                  className="mt-2 inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-[#26734D] cursor-pointer"
                                >
                                  <Check className="h-3 w-3" />
                                  <span>Acknowledge</span>
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
