import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  GitBranch,
  HelpCircle,
  Info,
  Lock,
  RefreshCw,
  ShieldCheck,
  TrainFront,
  XCircle,
} from 'lucide-react';
import { formatDateDMY, formatDuration } from '../data/seedData';
import { journeyRescueApiService } from '../services/journeyRescueApiService';
import {
  ConnectionRiskLevel,
  InterchangeConnectionAnalysis,
  JourneyRescueBookingSummary,
  JourneyRescueEvaluation,
  PageRoute,
  PassengerSection,
  RescueScenarioId,
  StationTransferRequirement,
  UserProfile,
} from '../types/railway';

interface JourneyRescuePageProps {
  user: UserProfile | null;
  initialBookingId?: string;
  onRequireAuth: () => void;
  onNavigate: (route: PageRoute, passengerSection?: PassengerSection) => void;
  onTrackBooking: (bookingId: string) => void;
}

const DEMO_SCENARIOS: { id: RescueScenarioId; label: string; hint: string }[] = [
  { id: 'booking_default', label: 'Default Sample', hint: 'Predefined delay by train' },
  { id: 'on_time', label: 'On Time (0m)', hint: 'Sufficient buffer' },
  { id: 'delay_15', label: 'Delay +15 min', hint: 'At Risk buffer' },
  { id: 'delay_40', label: 'Delay +40 min', hint: 'Critical buffer' },
  { id: 'insufficient_transfer', label: 'Short Transfer (25m)', hint: 'Below SBC 30m rule' },
  { id: 'missed', label: 'Missed (+70m)', hint: 'Arrives after departure' },
  { id: 'stale_or_missing', label: 'Stale / Missing Data', hint: 'Rejected 45m old feed' },
];

function riskBadgeClasses(risk: ConnectionRiskLevel): string {
  switch (risk) {
    case 'Safe':
      return 'bg-[#E6F2EB] text-[#1C573A] border-[#26734D]';
    case 'At Risk':
      return 'bg-[#FCF4D9] text-[#8C6300] border-[#E5B52B]';
    case 'Critical':
      return 'bg-[#FDF0DB] text-[#9A4E00] border-[#D97706]';
    case 'Missed':
      return 'bg-[#FDF1F0] text-[#9E2A2B] border-[#9E2A2B]';
    case 'Unknown':
    default:
      return 'bg-[#EAEFF5] text-[#17365D] border-[#17365D]';
  }
}

function riskNodeClasses(risk: ConnectionRiskLevel): string {
  switch (risk) {
    case 'Safe':
      return 'bg-[#26734D] border-[#1C573A] text-white';
    case 'At Risk':
      return 'bg-[#E5B52B] border-[#8C6300] text-[#17365D]';
    case 'Critical':
      return 'bg-[#D97706] border-[#9A4E00] text-white';
    case 'Missed':
      return 'bg-[#9E2A2B] border-[#751F20] text-white';
    case 'Unknown':
    default:
      return 'bg-[#4F5863] border-[#252A30] text-white';
  }
}

function RiskIcon({ risk, className = 'h-4 w-4' }: { risk: ConnectionRiskLevel; className?: string }) {
  switch (risk) {
    case 'Safe':
      return <CheckCircle2 className={className} />;
    case 'At Risk':
    case 'Critical':
      return <AlertTriangle className={className} />;
    case 'Missed':
      return <XCircle className={className} />;
    case 'Unknown':
    default:
      return <HelpCircle className={className} />;
  }
}

function formatSignedMinutes(mins: number | null): string {
  if (mins === null) return 'Unknown';
  const sign = mins > 0 ? '+' : '';
  return `${sign}${mins} min`;
}

export function JourneyRescuePage({
  user,
  initialBookingId,
  onRequireAuth,
  onNavigate,
  onTrackBooking,
}: JourneyRescuePageProps) {
  const [summaries, setSummaries] = useState<JourneyRescueBookingSummary[]>([]);
  const [selectedBookingId, setSelectedBookingId] = useState<string>(initialBookingId || '');
  const [scenario, setScenario] = useState<RescueScenarioId>('booking_default');
  const [evaluation, setEvaluation] = useState<JourneyRescueEvaluation | null>(null);
  const [transferRules, setTransferRules] = useState<StationTransferRequirement[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingEval, setLoadingEval] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadList = useCallback(async () => {
    if (!user) return;
    setLoadingList(true);
    setErrorMsg('');
    const [listRes, rules] = await Promise.all([
      journeyRescueApiService.listActiveBookings(user),
      journeyRescueApiService.fetchTransferRequirements(),
    ]);
    setLoadingList(false);
    setTransferRules(rules);

    if (!listRes.ok) {
      setErrorMsg(listRes.error || 'Could not load your active journeys.');
      setSummaries([]);
      return;
    }

    setSummaries(listRes.bookings);
    setSelectedBookingId((prev) => {
      if (initialBookingId && listRes.bookings.some((b) => b.bookingId === initialBookingId)) {
        return initialBookingId;
      }
      if (prev && listRes.bookings.some((b) => b.bookingId === prev)) {
        return prev;
      }
      const firstConnecting = listRes.bookings.find((b) => b.journeyType === 'connecting');
      return firstConnecting?.bookingId || listRes.bookings[0]?.bookingId || '';
    });
  }, [user, initialBookingId]);

  const loadEvaluation = useCallback(
    async (bookingId: string, nextScenario: RescueScenarioId) => {
      if (!user || !bookingId) return;
      setLoadingEval(true);
      setErrorMsg('');
      const res = await journeyRescueApiService.evaluateBooking(bookingId, user, {
        mode: 'demo',
        scenario: nextScenario,
      });
      setLoadingEval(false);
      if (!res.ok || !res.evaluation) {
        setErrorMsg(res.error || 'Could not evaluate connection feasibility.');
        setEvaluation(null);
        return;
      }
      setEvaluation(res.evaluation);
    },
    [user]
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (selectedBookingId && user) {
      void loadEvaluation(selectedBookingId, scenario);
    }
  }, [selectedBookingId, scenario, user, loadEvaluation]);

  const primaryConnection: InterchangeConnectionAnalysis | null = useMemo(() => {
    if (!evaluation || evaluation.connections.length === 0) return null;
    return evaluation.connections[0];
  }, [evaluation]);

  const connectingCount = useMemo(
    () => summaries.filter((b) => b.journeyType === 'connecting').length,
    [summaries]
  );

  if (!user) {
    return (
      <main className="flex-1 bg-[#F4F0E6] py-14 px-5 sm:px-8">
        <div className="max-w-xl mx-auto bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
          <div className="bg-[#17365D] border-b-[3px] border-[#E5B52B] px-6 py-4 flex items-center gap-3 text-white">
            <Lock className="h-5 w-5 text-[#E5B52B]" />
            <h1 className="font-board text-2xl font-bold uppercase tracking-[0.04em]">
              Journey Rescue · Sign In Required
            </h1>
          </div>
          <div className="p-6 space-y-4 text-sm text-[#4F5863]">
            <p>
              Sign in to monitor your own active railway bookings, evaluate interchange transfer buffers, and detect potentially missed connecting trains.
            </p>
            <div className="p-3 rounded-[2px] bg-[#F9F7F2] border border-[#CFC6B4] text-xs text-[#252A30]">
              Passengers can only analyse their own reservations. SmartRail never cancels or rebooks trains automatically.
            </div>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-5 py-2.5 rounded-[2px] bg-[#17365D] hover:bg-[#102642] text-white font-board text-sm font-bold uppercase tracking-[0.06em] cursor-pointer"
              >
                Login / Register
              </button>
              <button
                type="button"
                onClick={() => onNavigate('explore')}
                className="px-4 py-2.5 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] hover:bg-[#EAE4D6] text-[#252A30] text-sm font-semibold cursor-pointer"
              >
                Explore Trains
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 bg-[#F4F0E6] text-[#252A30] pb-16">
      {/* Header Banner */}
      <section className="bg-[#17365D] text-white border-b-4 border-[#E5B52B]">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#E5B52B] mb-1.5">
              SmartRail 2.0 · Connection Feasibility Engine (/journey-rescue)
            </p>
            <h1 className="font-board text-4xl sm:text-5xl font-bold uppercase tracking-[0.02em] leading-none">
              Journey Rescue
            </h1>
            <p className="text-sm text-[#D0DBE8] mt-2.5 max-w-2xl">
              Deterministic transfer buffer monitoring for connecting Indian railway journeys. Check incoming delays, station transfer requirements, and missed-connection risk in IST.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={loadingList || loadingEval}
              onClick={() => {
                void loadList();
                if (selectedBookingId) void loadEvaluation(selectedBookingId, scenario);
              }}
              className="h-10 px-4 inline-flex items-center gap-2 rounded-[2px] bg-[#E5B52B] hover:bg-[#D4A620] text-[#17365D] font-board text-sm font-bold uppercase tracking-[0.06em] cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loadingList || loadingEval ? 'animate-spin' : ''}`} />
              Recalculate
            </button>
            <button
              type="button"
              onClick={() => onNavigate('passenger-dashboard', 'bookings')}
              className="h-10 px-4 inline-flex items-center gap-2 rounded-[2px] border border-white/30 bg-[#102642] hover:bg-white/10 text-white text-xs font-semibold cursor-pointer"
            >
              My Bookings
            </button>
          </div>
        </div>
      </section>

      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 pt-6 space-y-6">
        {/* Data Source Reliability & Passenger Protection Banner */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="px-4 py-3.5 rounded-[2px] bg-[#FCF4D9] border border-[#E5B52B] border-l-4 flex items-start gap-3">
            <Info className="h-4 w-4 text-[#8C6300] shrink-0 mt-0.5" />
            <div className="text-xs text-[#252A30] leading-relaxed">
              <p className="font-board text-sm font-bold uppercase tracking-[0.04em] text-[#8C6300]">
                {evaluation?.modeLabel || 'Demonstration Mode (Simulated Predefined Scenarios)'}
              </p>
              <p className="mt-0.5">
                {evaluation?.disclaimer ||
                  'No authorised live Indian Railway running-status API is connected. Delay figures shown are predefined demonstration scenarios and are never presented as verified live feeds.'}
              </p>
            </div>
          </div>

          <div className="px-4 py-3.5 rounded-[2px] bg-white border border-[#17365D] border-l-4 flex items-start gap-3">
            <ShieldCheck className="h-4 w-4 text-[#17365D] shrink-0 mt-0.5" />
            <div className="text-xs text-[#252A30] leading-relaxed">
              <p className="font-board text-sm font-bold uppercase tracking-[0.04em] text-[#17365D]">
                Passenger Protection Guarantee
              </p>
              <p className="mt-0.5">
                {evaluation?.passengerProtectionNotice ||
                  'SmartRail never modifies, cancels, or rebooks your ticket automatically, and cannot promise a connecting train will wait. Always verify station announcements.'}
              </p>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="px-4 py-3 rounded-[2px] bg-[#FDF1F0] border border-[#9E2A2B] border-l-4 text-sm text-[#9E2A2B] flex items-center gap-2.5"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Rail: Active Bookings Selector */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
              <div className="px-4 py-3 bg-[#252A30] border-b-2 border-[#E5B52B] flex items-center justify-between">
                <h2 className="font-board text-sm font-bold uppercase tracking-[0.06em] text-[#E5B52B]">
                  Your Active Journeys ({summaries.length})
                </h2>
                <span className="font-mono text-[10px] text-[#D0DBE8]">
                  {connectingCount} Connecting
                </span>
              </div>

              {loadingList ? (
                <div className="p-6 text-center text-xs text-[#4F5863]">
                  Loading active bookings...
                </div>
              ) : summaries.length === 0 ? (
                <div className="p-6 text-center space-y-3">
                  <p className="text-sm text-[#4F5863]">
                    You have no active bookings to monitor yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('explore')}
                    className="px-4 py-2 rounded-[2px] bg-[#26734D] text-white font-board text-xs font-bold uppercase tracking-[0.06em] cursor-pointer"
                  >
                    Search Connecting Trains
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#EAE4D6]">
                  {summaries.map((b) => {
                    const selected = b.bookingId === selectedBookingId;
                    return (
                      <button
                        key={b.bookingId}
                        type="button"
                        onClick={() => {
                          setSelectedBookingId(b.bookingId);
                          setScenario('booking_default');
                        }}
                        className={`w-full text-left p-4 transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#FCF4D9]/70 border-l-4 border-l-[#17365D]'
                            : 'bg-white hover:bg-[#F9F7F2] border-l-4 border-l-transparent'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[#17365D]">
                            PNR {b.pnr}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] border font-board text-[11px] font-bold uppercase tracking-[0.04em] ${riskBadgeClasses(
                              b.overallRisk
                            )}`}
                          >
                            <RiskIcon risk={b.overallRisk} className="h-3 w-3" />
                            {b.overallRisk}
                          </span>
                        </div>
                        <p className="font-semibold text-sm text-[#252A30] mt-1.5">
                          {b.originCode} → {b.destinationCode}
                          {b.interchangeCodes.length > 0 && (
                            <span className="text-xs font-normal text-[#4F5863] ml-1.5">
                              (via {b.interchangeCodes.join(', ')})
                            </span>
                          )}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-[#4F5863] font-mono">
                          <span>{b.legsCount} leg{b.legsCount > 1 ? 's' : ''}</span>
                          <span>·</span>
                          <span>{formatDateDMY(b.journeyDate)}</span>
                          {b.minBufferMinutes !== null && (
                            <>
                              <span>·</span>
                              <span className="font-semibold text-[#17365D]">
                                Buffer {formatSignedMinutes(b.minBufferMinutes)}
                              </span>
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Station Minimum Transfer Rules */}
            <div className="bg-white rounded-[2px] border border-[#BFB59E] overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F9F7F2] border-b border-[#CFC6B4]">
                <h3 className="font-board text-xs font-bold uppercase tracking-[0.06em] text-[#17365D]">
                  Minimum Station Transfer Times
                </h3>
              </div>
              <div className="divide-y divide-[#EAE4D6] max-h-64 overflow-y-auto">
                {(evaluation?.stationTransferRules.length
                  ? evaluation.stationTransferRules
                  : transferRules
                ).map((rule) => (
                  <div key={rule.stationCode} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="station-sign px-1.5 py-0.5 text-[10px] mr-2">
                        {rule.stationCode}
                      </span>
                      <span className="text-[#4F5863] truncate">{rule.stationName}</span>
                    </div>
                    <span className="font-mono font-bold text-[#17365D] whitespace-nowrap">
                      {rule.minTransferMinutes} min
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </aside>

          {/* Main Dashboard Panel */}
          <section className="lg:col-span-8 space-y-6">
            {/* Demonstration Scenario Selector */}
            {selectedBookingId && (
              <div className="bg-white rounded-[2px] border border-[#BFB59E] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-board text-sm font-bold uppercase tracking-[0.04em] text-[#17365D]">
                      Demonstration Delay Scenarios
                    </p>
                    <p className="text-[11px] text-[#4F5863]">
                      Test deterministic connection buffer calculations using predefined simulated delay inputs. Original bookings are never altered.
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-[2px] bg-[#FCF4D9] border border-[#E5B52B] font-mono text-[10px] font-bold uppercase text-[#8C6300]">
                    Simulated Test Input
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {DEMO_SCENARIOS.map((sc) => {
                    const active = scenario === sc.id;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => setScenario(sc.id)}
                        title={sc.hint}
                        className={`px-3 py-1.5 rounded-[2px] border text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#17365D] border-[#17365D] text-[#E5B52B]'
                            : 'bg-[#F9F7F2] border-[#BFB59E] text-[#252A30] hover:bg-[#EAE4D6]'
                        }`}
                      >
                        {sc.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {loadingEval && !evaluation ? (
              <div className="bg-white rounded-[2px] border border-[#BFB59E] p-12 text-center text-sm text-[#4F5863]">
                Evaluating connection feasibility on the backend...
              </div>
            ) : !evaluation ? (
              <div className="bg-white rounded-[2px] border border-[#BFB59E] p-12 text-center text-sm text-[#4F5863]">
                Select an active booking on the left to inspect its Journey Rescue analysis.
              </div>
            ) : (
              <>
                {/* Journey Overview Header */}
                <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
                  <div className="px-5 py-4 bg-[#F9F7F2] border-b border-[#CFC6B4] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#17365D]">
                          PNR {evaluation.pnr}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-[2px] bg-[#EAEFF5] text-[#17365D] font-mono text-[10px] font-bold uppercase">
                          {evaluation.journeyType} · {evaluation.legs.length} leg
                          {evaluation.legs.length > 1 ? 's' : ''}
                        </span>
                        <span className="font-mono text-[10px] text-[#4F5863]">
                          {evaluation.timezone}
                        </span>
                      </div>
                      <h2 className="font-board text-2xl sm:text-3xl font-bold uppercase tracking-[0.02em] text-[#17365D] mt-1">
                        {evaluation.originCode} → {evaluation.destinationCode}
                      </h2>
                      <p className="text-xs text-[#4F5863] mt-0.5">{evaluation.overallSummary}</p>
                    </div>
                    <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 font-board text-base font-bold uppercase tracking-[0.05em] ${riskBadgeClasses(
                          evaluation.overallRisk
                        )}`}
                      >
                        <RiskIcon risk={evaluation.overallRisk} className="h-4 w-4" />
                        {evaluation.overallRisk}
                      </span>
                      <button
                        type="button"
                        onClick={() => onTrackBooking(evaluation.bookingId)}
                        className="font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] hover:text-[#26734D] underline underline-offset-2 cursor-pointer"
                      >
                        Open Live Tracking →
                      </button>
                    </div>
                  </div>

                  {/* Primary KPI Strip */}
                  {primaryConnection ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[#EAE4D6] bg-white">
                      <MetricCell label="Interchange" value={primaryConnection.stationCode} sub={primaryConnection.stationName} />
                      <MetricCell
                        label="Expected Arrival"
                        value={primaryConnection.expectedIncomingArrival || 'Unknown'}
                        sub={
                          primaryConnection.delayMinutes !== null
                            ? `Sched ${primaryConnection.scheduledIncomingArrival} (${
                                primaryConnection.delayMinutes > 0
                                  ? `+${primaryConnection.delayMinutes}m`
                                  : 'On time'
                              })`
                            : `Sched ${primaryConnection.scheduledIncomingArrival}`
                        }
                      />
                      <MetricCell
                        label="Next Departure"
                        value={primaryConnection.outgoingDeparture}
                        sub={formatDateDMY(primaryConnection.outgoingDepartureDate)}
                      />
                      <MetricCell
                        label="Remaining Transfer"
                        value={
                          primaryConnection.availableInterchangeMinutes !== null
                            ? `${primaryConnection.availableInterchangeMinutes} min`
                            : 'Unknown'
                        }
                        sub={`Req ${primaryConnection.requiredTransferMinutes} min`}
                      />
                      <MetricCell
                        label="Connection Buffer"
                        value={formatSignedMinutes(primaryConnection.connectionBufferMinutes)}
                        sub="Dep − Exp Arr − Req"
                      />
                      <MetricCell
                        label="Last Update"
                        value={
                          primaryConnection.lastUpdatedAt
                            ? new Date(primaryConnection.lastUpdatedAt).toLocaleTimeString('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit',
                                hour12: false,
                              })
                            : 'N/A'
                        }
                        sub={primaryConnection.reliability.toUpperCase()}
                      />
                    </div>
                  ) : (
                    <div className="p-5 text-sm text-[#4F5863] flex flex-wrap items-center justify-between gap-4">
                      <span>
                        This reservation is a <strong>direct train journey</strong> with zero interchanges. Transfer buffer analysis applies to multi-leg connecting journeys.
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('explore')}
                        className="px-4 py-2 rounded-[2px] bg-[#17365D] text-white font-board text-xs font-bold uppercase tracking-[0.05em] cursor-pointer"
                      >
                        Plan Connecting Route
                      </button>
                    </div>
                  )}
                </div>

                {/* Railway Route-Line Visualization */}
                <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
                  <div className="px-5 py-3 bg-[#252A30] border-b-2 border-[#E5B52B] flex items-center justify-between gap-3">
                    <h3 className="font-board text-sm font-bold uppercase tracking-[0.06em] text-[#E5B52B] flex items-center gap-2">
                      <GitBranch className="h-4 w-4" />
                      Railway Route &amp; Interchange Line
                    </h3>
                    <span className="font-mono text-[10px] text-[#D0DBE8]">
                      Source: {evaluation.sourceLabel}
                    </span>
                  </div>

                  <div className="p-5 sm:p-6 space-y-0">
                    {evaluation.legs.map((leg, idx) => {
                      const conn = evaluation.connections[idx];
                      return (
                        <div key={`${leg.trainNumber}-${idx}`}>
                          {/* Train Leg Segment */}
                          <div className="flex gap-4">
                            <div className="flex flex-col items-center shrink-0 w-8">
                              <div className="h-6 w-6 rounded-full bg-[#17365D] border-2 border-[#E5B52B] flex items-center justify-center text-white">
                                <TrainFront className="h-3.5 w-3.5" />
                              </div>
                              <div className="w-1 flex-1 bg-[#17365D] min-h-[56px]" />
                            </div>
                            <div className="flex-1 pb-5">
                              <div className="p-4 rounded-[2px] bg-[#F9F7F2] border border-[#CFC6B4]">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="station-sign px-2 py-0.5 text-[11px]">
                                      {leg.trainNumber}
                                    </span>
                                    <span className="font-semibold text-sm text-[#17365D]">
                                      {leg.trainName}
                                    </span>
                                    {leg.overnight && (
                                      <span className="px-1.5 py-0.5 rounded-[2px] bg-[#17365D] text-[#E5B52B] font-mono text-[10px] font-bold">
                                        OVERNIGHT
                                      </span>
                                    )}
                                  </div>
                                  <span className="font-mono text-xs text-[#4F5863]">
                                    {leg.classType} · {leg.coach} · {formatDuration(leg.durationMinutes)}
                                  </span>
                                </div>

                                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                  <div>
                                    <p className="font-mono text-[10px] uppercase text-[#4F5863]">
                                      Departs {formatDateDMY(leg.departureDate)}
                                    </p>
                                    <p className="font-semibold text-[#252A30] mt-0.5">
                                      {leg.scheduledDepartureTime} IST · {leg.originName} ({leg.originCode})
                                    </p>
                                  </div>
                                  <div>
                                    <p className="font-mono text-[10px] uppercase text-[#4F5863]">
                                      Arrives {formatDateDMY(leg.arrivalDate)}
                                    </p>
                                    <p className="font-semibold text-[#252A30] mt-0.5">
                                      Sched {leg.scheduledArrivalTime} IST
                                      {leg.expectedArrivalTime && (
                                        <span
                                          className={`ml-2 font-mono font-bold ${
                                            (leg.delayMinutes ?? 0) > 0
                                              ? 'text-[#9A4E00]'
                                              : 'text-[#26734D]'
                                          }`}
                                        >
                                          → Exp {leg.expectedArrivalTime} IST
                                        </span>
                                      )}
                                      {' · '}
                                      {leg.destinationName} ({leg.destinationCode})
                                    </p>
                                  </div>
                                </div>

                                <div className="mt-2.5 pt-2.5 border-t border-[#EAE4D6] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4F5863]">
                                  <span>
                                    Feed:{' '}
                                    <strong className="text-[#17365D]">{leg.update.source}</strong>
                                  </span>
                                  <span>
                                    Reliability:{' '}
                                    <strong className="font-mono uppercase text-[#17365D]">
                                      {leg.update.reliability}
                                    </strong>
                                    {leg.update.staleReason ? ` — ${leg.update.staleReason}` : ''}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Interchange Node */}
                          {conn && (
                            <div className="flex gap-4">
                              <div className="flex flex-col items-center shrink-0 w-8">
                                <div
                                  className={`h-7 w-7 rounded-full border-2 flex items-center justify-center ${riskNodeClasses(
                                    conn.riskLevel
                                  )}`}
                                >
                                  <RiskIcon risk={conn.riskLevel} className="h-3.5 w-3.5" />
                                </div>
                                <div className="w-1 flex-1 border-l-2 border-dashed border-[#17365D] min-h-[36px]" />
                              </div>
                              <div className="flex-1 pb-5">
                                <div
                                  className={`p-4 rounded-[2px] border-2 ${riskBadgeClasses(
                                    conn.riskLevel
                                  )}`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <Clock className="h-4 w-4 shrink-0" />
                                      <span className="font-board text-base font-bold uppercase tracking-[0.04em]">
                                        Interchange at {conn.stationName} ({conn.stationCode}) ·{' '}
                                        {conn.riskLevel}
                                      </span>
                                    </div>
                                    <span className="font-mono text-xs font-bold">
                                      Buffer: {formatSignedMinutes(conn.connectionBufferMinutes)}
                                    </span>
                                  </div>

                                  <p className="text-xs mt-1.5 text-[#252A30]">{conn.reason}</p>

                                  <div className="mt-3 p-2.5 rounded-[2px] bg-white/80 border border-black/10 font-mono text-[11px] text-[#17365D] flex flex-wrap items-center gap-2">
                                    <span>
                                      Dep {conn.outgoingDeparture} ({formatDateDMY(conn.outgoingDepartureDate)})
                                    </span>
                                    <ArrowRight className="h-3 w-3" />
                                    <span>
                                      Exp Arr {conn.expectedIncomingArrival || 'Unknown'}
                                    </span>
                                    <span>−</span>
                                    <span>Req {conn.requiredTransferMinutes} min</span>
                                    <span>=</span>
                                    <strong>
                                      {formatSignedMinutes(conn.connectionBufferMinutes)}
                                    </strong>
                                  </div>

                                  <p className="text-xs mt-2.5 text-[#252A30]/90">
                                    <strong>Guidance:</strong> {conn.guidance}
                                  </p>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Final Destination Marker */}
                    {evaluation.legs.length > 0 && (
                      <div className="flex gap-4 items-center">
                        <div className="flex flex-col items-center shrink-0 w-8">
                          <div className="h-6 w-6 rounded-full bg-[#26734D] border-2 border-white ring-2 ring-[#26734D] flex items-center justify-center text-white">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </div>
                        </div>
                        <div className="text-sm font-bold text-[#17365D]">
                          Destination:{' '}
                          {evaluation.legs[evaluation.legs.length - 1].destinationName} (
                          {evaluation.legs[evaluation.legs.length - 1].destinationCode}) · Arrives{' '}
                          {formatDateDMY(evaluation.legs[evaluation.legs.length - 1].arrivalDate)}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

function MetricCell({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="p-4">
      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#4F5863]">
        {label}
      </p>
      <p className="font-board text-xl font-bold text-[#17365D] mt-1 tabular-nums leading-tight">
        {value}
      </p>
      <p className="text-[11px] text-[#4F5863] mt-0.5 truncate" title={sub}>
        {sub}
      </p>
    </div>
  );
}
