import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  GitBranch,
  Info,
  X,
} from 'lucide-react';
import {
  ALL_TRAVEL_CLASSES,
  CLASS_LABELS,
  formatCurrency,
  formatDateDMY,
  formatDuration,
} from '../data/seedData';
import { bookingApiService } from '../services/bookingApiService';
import {
  getDefaultNotificationPreference,
  notificationService,
} from '../services/notificationService';
import { railwayService } from '../services/railwayService';
import { downloadTicketPdf } from '../services/ticketPdfService';
import {
  AgentPassengerDetail,
  ConnectingJourney,
  PassengerBooking,
  SearchQuery,
  Station,
  Train,
  TrainType,
  TravelClass,
  UserProfile,
} from '../types/railway';
import { TrainSearchForm } from '../components/TrainSearchForm';
import { ETicketModal } from '../components/ETicketModal';
import { StatusLabel } from '../components/ui/StatusLabel';

interface ExploreTrainsPageProps {
  stations: Station[];
  trains: Train[];
  searchQuery: SearchQuery;
  user: UserProfile | null;
  onSearch: (query: SearchQuery) => void;
  onRequireAuth: () => void;
  onBookingCreated: (booking: PassengerBooking) => void;
  onTrackBooking: (bookingId: string) => void;
  onOpenMyBookings?: () => void;
}

type SortOption = 'departure' | 'duration' | 'fare';

interface ReservationTarget {
  kind: 'direct' | 'connecting';
  title: string;
  subtitle: string;
  legs: { train: Train; classType: TravelClass }[];
  connectingJourney?: ConnectingJourney;
}

function defaultPassengers(count: number, user: UserProfile | null): AgentPassengerDetail[] {
  return Array.from({ length: Math.max(1, Math.min(6, count)) }, (_, idx) => ({
    name: idx === 0 && user ? user.fullName : '',
    age: idx === 0 ? 25 : 28,
    gender: 'Female',
  }));
}

export function ExploreTrainsPage({
  stations,
  trains,
  searchQuery,
  user,
  onSearch,
  onRequireAuth,
  onBookingCreated,
  onTrackBooking,
  onOpenMyBookings,
}: ExploreTrainsPageProps) {
  const [typeFilter, setTypeFilter] = useState<TrainType | 'All'>('All');
  const [classFilter, setClassFilter] = useState<TravelClass | 'All'>(
    searchQuery.travelClass || 'All'
  );
  const [sortBy, setSortBy] = useState<SortOption>('departure');
  const [showAllRoutes, setShowAllRoutes] = useState(false);

  useEffect(() => {
    setClassFilter(searchQuery.travelClass || 'All');
  }, [searchQuery.travelClass]);

  const [reservationTarget, setReservationTarget] = useState<ReservationTarget | null>(null);
  const [legClasses, setLegClasses] = useState<TravelClass[]>([]);
  const [selectedQuota, setSelectedQuota] = useState<'GN' | 'TQ' | 'LD' | 'SS'>('GN');
  const [passengerForms, setPassengerForms] = useState<AgentPassengerDetail[]>([]);
  const [enableSmartAlerts, setEnableSmartAlerts] = useState<boolean>(true);
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [confirmedBooking, setConfirmedBooking] = useState<PassengerBooking | null>(null);
  const [viewingTicket, setViewingTicket] = useState<PassengerBooking | null>(null);

  const filteredTrains = useMemo(() => {
    const base = trains.filter((t) => {
      if (t.active === false) return false;
      if (!showAllRoutes) {
        if (searchQuery.from && t.originCode !== searchQuery.from) return false;
        if (searchQuery.to && t.destinationCode !== searchQuery.to) return false;
      }
      if (typeFilter !== 'All' && t.type !== typeFilter) return false;
      if (classFilter !== 'All' && !t.classes.some((c) => c.classType === classFilter)) {
        return false;
      }
      return true;
    });

    return [...base].sort((a, b) => {
      if (sortBy === 'duration') return a.durationMinutes - b.durationMinutes;
      if (sortBy === 'fare') {
        const minA = Math.min(...a.classes.map((c) => c.fare));
        const minB = Math.min(...b.classes.map((c) => c.fare));
        return minA - minB;
      }
      return a.departureTime.localeCompare(b.departureTime);
    });
  }, [trains, searchQuery, typeFilter, classFilter, sortBy, showAllRoutes]);

  const connectingJourneys = useMemo(() => {
    if (showAllRoutes || !searchQuery.from || !searchQuery.to || searchQuery.from === searchQuery.to) {
      return [];
    }
    return railwayService.findConnectingJourneys({
      from: searchQuery.from,
      to: searchQuery.to,
    });
  }, [searchQuery.from, searchQuery.to, showAllRoutes, trains]);

  const openDirectReservation = (train: Train, cls: TravelClass) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setReservationTarget({
      kind: 'direct',
      title: `${train.number} · ${train.name}`,
      subtitle: `${train.originCode} (${train.departureTime} IST) → ${train.destinationCode} (${train.arrivalTime} IST)`,
      legs: [{ train, classType: cls }],
    });
    setLegClasses([cls]);
    setSelectedQuota('GN');
    setPassengerForms(defaultPassengers(searchQuery.passengers, user));
    setBookingError('');
    setConfirmedBooking(null);
  };

  const openConnectingReservation = (journey: ConnectingJourney) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const chosenDefaults = journey.legs.map((l) => {
      const sorted = [...l.classes].sort((a, b) => a.fare - b.fare);
      return sorted[0].classType;
    });
    setReservationTarget({
      kind: 'connecting',
      title: `${journey.legs[0].originCode} → ${journey.legs[journey.legs.length - 1].destinationCode} Connecting Journey`,
      subtitle: `${journey.legs.length} Train Legs · Via ${journey.interchanges.map((ic) => ic.stationCode).join(' / ')}`,
      legs: journey.legs.map((train, idx) => ({ train, classType: chosenDefaults[idx] })),
      connectingJourney: journey,
    });
    setLegClasses(chosenDefaults);
    setSelectedQuota('GN');
    setPassengerForms(defaultPassengers(searchQuery.passengers, user));
    setBookingError('');
    setConfirmedBooking(null);
  };

  const updatePassengerField = (
    index: number,
    patch: Partial<AgentPassengerDetail>
  ) => {
    setPassengerForms((prev) =>
      prev.map((pax, idx) => (idx === index ? { ...pax, ...patch } : pax))
    );
  };

  const confirmReservation = async () => {
    if (!reservationTarget || !user || bookingSubmitting) return;

    const invalidPax = passengerForms.find(
      (p) => p.name.trim().length < 2 || !Number.isFinite(p.age) || p.age < 1 || p.age > 120
    );
    if (invalidPax) {
      setBookingError('Please enter a valid full name (at least 2 letters) and age (1–120) for every passenger.');
      return;
    }

    setBookingSubmitting(true);
    setBookingError('');

    try {
      const res = await bookingApiService.createBooking(
        {
          legs: reservationTarget.legs.map((l, idx) => ({
            trainNumber: l.train.number,
            classType: legClasses[idx] || l.classType,
          })),
          journeyDate: searchQuery.date,
          passengersCount: passengerForms.length,
          quota: selectedQuota,
          boardingStationCode: reservationTarget.legs[0].train.originCode,
          passengerDetails: passengerForms.map((p) => ({
            name: p.name.trim(),
            age: Number(p.age),
            gender: p.gender,
          })),
        },
        user
      );

      if (!res.ok || !res.booking) {
        setBookingError(res.error || 'Could not complete reservation on the server.');
        return;
      }

      const created = res.booking;
      const pref = getDefaultNotificationPreference(created.id);
      notificationService.savePreference({
        ...pref,
        enabled: enableSmartAlerts,
      });

      setConfirmedBooking(created);
      onBookingCreated(created);
    } finally {
      setBookingSubmitting(false);
    }
  };

  const handleResetFilters = () => {
    setTypeFilter('All');
    setClassFilter('All');
    setSortBy('departure');
    setShowAllRoutes(true);
  };

  const activeRouteLabel = showAllRoutes
    ? 'ALL NETWORK ROUTES'
    : `${searchQuery.from || 'ANY'} → ${searchQuery.to || 'ANY'}`;

  const previewTotalFare = useMemo(() => {
    if (!reservationTarget) return 0;
    const pax = Math.max(1, passengerForms.length);
    const tatkalPerLeg = selectedQuota === 'TQ' ? 100 * pax : 0;
    return reservationTarget.legs.reduce((sum, leg, idx) => {
      const chosenCls = legClasses[idx] || leg.classType;
      const opt =
        leg.train.classes.find((c) => c.classType === chosenCls) || leg.train.classes[0];
      return sum + opt.fare * pax + tatkalPerLeg;
    }, 0);
  }, [reservationTarget, legClasses, passengerForms.length, selectedQuota]);

  return (
    <div className="bg-[#F4F0E6] min-h-[calc(100vh-4rem)]">
      {/* Station Departure Header Band */}
      <div className="bg-[#17365D] text-white border-b-4 border-[#E5B52B] py-8">
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="font-mono text-xs text-[#E5B52B] uppercase tracking-widest">
                Digital Train Departure Board · IST 24-Hr
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-wide mt-0.5">
                Train Search &amp; Connecting Journeys
              </h1>
            </div>
            <span className="station-sign px-3 py-1 text-sm rounded-[2px] self-start sm:self-auto">
              {activeRouteLabel}
            </span>
          </div>

          <TrainSearchForm
            stations={stations}
            initialQuery={searchQuery}
            onSearch={(q) => {
              setShowAllRoutes(false);
              onSearch(q);
            }}
            variant="compact"
            submitLabel="Update Board"
          />
        </div>
      </div>

      <div className="mx-auto max-w-[1280px] px-5 sm:px-8 py-8 space-y-6">
        {/* Demo Notice Bar */}
        <div className="bg-[#FCF4D9] border-2 border-[#E5B52B] rounded-[2px] px-4 py-2.5 flex items-center gap-2.5 text-xs text-[#252A30]">
          <Info className="h-4 w-4 text-[#8C6300] shrink-0" />
          <span>
            <strong>Demonstration timetable:</strong> Train numbers, fares, and AVL/RAC/WL counts are simulated academic data and are not live IRCTC records.
          </span>
        </div>

        {/* Timetable Filter Bar */}
        <div className="bg-white rounded-[2px] border border-[#BFB59E] p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['All', 'Vande Bharat', 'Rajdhani / Shatabdi', 'Superfast Express', 'Mail / Express'] as const).map(
              (t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-3 py-1.5 rounded-[2px] font-display text-xs font-bold uppercase tracking-wider border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    typeFilter === t
                      ? 'bg-[#17365D] text-[#E5B52B] border-[#17365D]'
                      : 'bg-[#F4F0E6] text-[#252A30] border-[#CFC6B4] hover:border-[#17365D]'
                  }`}
                >
                  {t}
                </button>
              )
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="class-filter" className="font-mono text-[11px] font-bold uppercase text-[#4F5863]">
                Class
              </label>
              <select
                id="class-filter"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value as TravelClass | 'All')}
                className="h-9 px-2.5 rounded-[2px] border border-[#17365D]/40 bg-[#F9F7F2] text-xs font-semibold text-[#252A30]"
              >
                <option value="All">All Classes</option>
                {ALL_TRAVEL_CLASSES.map((c) => (
                  <option key={c} value={c}>
                    {CLASS_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="sort-trains" className="font-mono text-[11px] font-bold uppercase text-[#4F5863]">
                Sort
              </label>
              <select
                id="sort-trains"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="h-9 px-2.5 rounded-[2px] border border-[#17365D]/40 bg-[#F9F7F2] text-xs font-semibold text-[#252A30]"
              >
                <option value="departure">Departure (IST)</option>
                <option value="duration">Fastest Duration</option>
                <option value="fare">Lowest Fare (₹)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#252A30]">
          <p className="font-mono uppercase tracking-wide tabular-nums">
            Showing <strong className="text-[#17365D]">{filteredTrains.length}</strong> direct{' '}
            {filteredTrains.length === 1 ? 'train' : 'trains'} ·{' '}
            <strong>{formatDateDMY(searchQuery.date)}</strong> ·{' '}
            <strong>{searchQuery.passengers} Pax</strong>
          </p>
          {!showAllRoutes && (
            <button
              type="button"
              onClick={() => setShowAllRoutes(true)}
              className="font-display text-sm font-bold uppercase tracking-wider text-[#17365D] underline hover:text-[#26734D] cursor-pointer"
            >
              Show All {trains.length} Network Trains
            </button>
          )}
        </div>

        {/* Digital Departure Board */}
        {filteredTrains.length === 0 ? (
          <div className="bg-white rounded-[2px] border-2 border-[#17365D] p-10 text-center">
            <h2 className="font-display text-2xl font-bold uppercase text-[#17365D]">
              No Direct Trains Found for {activeRouteLabel}
            </h2>
            <p className="text-sm text-[#4F5863] mt-1.5 max-w-md mx-auto">
              {connectingJourneys.length > 0
                ? 'Validated connecting journeys with interchange stations are shown below.'
                : 'Try SBC → MAS, CSMT → NDLS, or view the entire demonstration timetable.'}
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-5 px-5 py-2.5 rounded-[2px] bg-[#17365D] text-white font-display text-sm font-bold uppercase tracking-wider hover:bg-[#26734D] transition-colors cursor-pointer"
            >
              Show Entire Timetable
            </button>
          </div>
        ) : (
          <div className="border-2 border-[#252A30] rounded-[2px] overflow-hidden bg-white">
            {/* Departure Board Column Strip (Desktop) */}
            <div className="hidden lg:grid grid-cols-12 bg-[#252A30] text-[#E5B52B] font-mono text-[11px] font-semibold uppercase tracking-wider px-5 py-2.5 border-b-2 border-[#E5B52B]">
              <div className="col-span-4">Train No. / Name</div>
              <div className="col-span-3">Departure → Arrival (IST)</div>
              <div className="col-span-1 text-center">Duration</div>
              <div className="col-span-4 text-right">Select Class · Seat Status · Fare (₹)</div>
            </div>

            <div className="divide-y-2 divide-[#EAE4D6]">
              {filteredTrains.map((train) => (
                <article
                  key={train.id}
                  className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center hover:bg-[#FBF9F4] transition-colors"
                >
                  {/* Train Number & Name */}
                  <div className="lg:col-span-4 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="bg-[#252A30] text-[#E5B52B] font-board text-base font-bold px-2.5 py-0.5 rounded-[2px] tracking-wider">
                        {train.number}
                      </span>
                      <StatusLabel status={train.status} />
                    </div>
                    <h2 className="font-display text-xl font-bold uppercase tracking-wide text-[#17365D] leading-tight">
                      {train.name}
                    </h2>
                    <p className="text-[11px] font-mono text-[#4F5863]">
                      {train.type} · Runs: {train.daysOfOperation} · {train.distanceKm} km
                    </p>
                  </div>

                  {/* Departure & Arrival Timings */}
                  <div className="lg:col-span-3 flex items-center justify-between lg:justify-start gap-3">
                    <div>
                      <p className="font-board text-3xl font-bold text-[#252A30] leading-none tabular-nums">
                        {train.departureTime}
                      </p>
                      <span className="station-sign inline-block mt-1 px-1.5 py-0.5 text-[10px] rounded-[1px]">
                        {train.originCode}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 text-[#17365D] flex-1 max-w-[70px]">
                      <span className="h-[2px] flex-1 bg-[#17365D]" />
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                    </div>

                    <div className="text-right lg:text-left">
                      <p className="font-board text-3xl font-bold text-[#252A30] leading-none tabular-nums">
                        {train.arrivalTime}
                      </p>
                      <span className="inline-block mt-1 px-1.5 py-0.5 rounded-[1px] bg-[#26734D] text-white font-board text-[10px] font-bold uppercase tracking-wider">
                        {train.destinationCode}
                      </span>
                    </div>
                  </div>

                  {/* Duration */}
                  <div className="lg:col-span-1 text-left lg:text-center font-mono text-xs text-[#252A30] tabular-nums">
                    <p className="font-bold">{formatDuration(train.durationMinutes)}</p>
                    <p className="text-[10px] text-[#4F5863]">{train.stops} halts</p>
                  </div>

                  {/* Travel Class, Seat Availability & Fare */}
                  <div className="lg:col-span-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-2">
                    {train.classes.map((cls) => {
                      const availClass =
                        cls.availabilityCategory === 'AVL'
                          ? 'text-[#26734D] border-[#B7D9C6] bg-[#E6F2EB]/60 hover:border-[#26734D]'
                          : cls.availabilityCategory === 'RAC'
                          ? 'text-[#8C6300] border-[#E5CE85] bg-[#FCF4D9]/60 hover:border-[#8C6300]'
                          : 'text-[#9B2C2C] border-[#E5B8B8] bg-[#FBEAEA]/60 hover:border-[#9B2C2C]';

                      return (
                        <button
                          key={cls.classType}
                          type="button"
                          disabled={train.status === 'Maintenance'}
                          onClick={() => openDirectReservation(train, cls.classType)}
                          className={`text-left p-2 rounded-[2px] border-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer ${availClass}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-board text-sm font-extrabold text-[#17365D]">
                              {cls.classType}
                            </span>
                            <span className="font-mono text-[10px] font-bold">
                              {cls.coachPrefix}
                            </span>
                          </div>
                          <p className="font-board text-lg font-bold text-[#252A30] leading-tight mt-0.5 tabular-nums">
                            {formatCurrency(cls.fare)}
                          </p>
                          <p className="font-mono text-[10px] font-bold uppercase tabular-nums">
                            {cls.availabilityLabel}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {/* Connecting Journeys — Railway Route-Line Visualisation */}
        {connectingJourneys.length > 0 && (
          <section className="pt-4 space-y-4">
            <div className="pb-3 border-b-2 border-[#17365D] flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-wide text-[#17365D] inline-flex items-center gap-2">
                  <GitBranch className="h-5 w-5 text-[#26734D]" />
                  <span>Connecting Train Routes (Change-Train Visualisation)</span>
                </h2>
                <p className="text-xs font-mono text-[#4F5863] mt-0.5">
                  Validated layover windows (35 min to 8 hr) across Indian junction stations. Book all legs on one combined PNR ticket.
                </p>
              </div>
              <span className="station-sign px-2.5 py-0.5 text-xs rounded-[1px] self-start">
                {connectingJourneys.length} Option{connectingJourneys.length > 1 ? 's' : ''}
              </span>
            </div>

            <div className="space-y-4">
              {connectingJourneys.map((journey) => (
                <article
                  key={journey.id}
                  className="bg-white border-2 border-[#17365D] rounded-[2px] overflow-hidden"
                >
                  {/* Route Header */}
                  <div className="bg-[#17365D] text-white px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b-[3px] border-[#E5B52B]">
                    <div className="flex flex-wrap items-center gap-2 font-display text-sm font-bold uppercase tracking-wider">
                      <span>
                        {journey.stopsCount} Interchange{journey.stopsCount > 1 ? 's' : ''}
                      </span>
                      <span className="text-[#E5B52B]">·</span>
                      <span>
                        Via {journey.interchanges.map((ic) => ic.stationCode).join(' / ')}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums">
                      <span>
                        Total: <strong className="text-[#E5B52B]">{formatDuration(journey.totalDurationMinutes)}</strong>
                      </span>
                      <span>
                        From <strong className="text-white">{formatCurrency(journey.minTotalFare)}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => openConnectingReservation(journey)}
                        className="px-3.5 py-1.5 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] text-white font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                      >
                        Book Combined Ticket
                      </button>
                    </div>
                  </div>

                  {/* Visual Vertical Railway Route Line */}
                  <div className="p-5">
                    {journey.legs.map((leg, idx) => {
                      const interchange = journey.interchanges[idx];
                      return (
                        <div key={`${journey.id}-${leg.id}`} className="relative pl-7">
                          <div
                            aria-hidden="true"
                            className="absolute left-[9px] top-2 bottom-0 w-[4px] bg-[#17365D]"
                          />
                          <span
                            aria-hidden="true"
                            className="absolute left-[2px] top-2 h-[18px] w-[18px] rounded-full bg-white border-[4px] border-[#17365D]"
                          />

                          <div className="pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-dashed border-[#CFC6B4] mb-4">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="station-sign px-1.5 py-0.5 text-[11px] rounded-[1px]">
                                  {leg.originCode}
                                </span>
                                <span className="bg-[#252A30] text-[#E5B52B] font-board text-xs font-bold px-2 py-0.5 rounded-[1px]">
                                  LEG {idx + 1} · {leg.number}
                                </span>
                                <span className="font-display text-lg font-bold uppercase text-[#17365D]">
                                  {leg.name}
                                </span>
                              </div>
                              <p className="mt-1 font-mono text-xs text-[#252A30] tabular-nums">
                                Dep <strong>{leg.departureTime} IST</strong> ({leg.originCode}) → Arr{' '}
                                <strong>{leg.arrivalTime} IST</strong> ({leg.destinationCode}) ·{' '}
                                {formatDuration(leg.durationMinutes)} · {leg.distanceKm} km
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => openDirectReservation(leg, leg.classes[0].classType)}
                              className="px-3 py-1.5 rounded-[2px] border border-[#17365D] bg-[#F9F7F2] hover:bg-[#FCF4D9] text-[#17365D] font-display text-xs font-bold uppercase tracking-wider whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Book Leg {idx + 1} Only
                            </button>
                          </div>

                          {interchange && (
                            <div className="relative mb-4 bg-[#FCF4D9] border-2 border-[#1A1D21] rounded-[2px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                              <span
                                aria-hidden="true"
                                className="absolute -left-[26px] top-1/2 -translate-y-1/2 h-[18px] w-[18px] rounded-[2px] bg-[#E5B52B] border-2 border-[#1A1D21]"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="station-sign px-2 py-0.5 text-xs rounded-[1px]">
                                  Change at {interchange.stationCode}
                                </span>
                                <span className="text-xs font-semibold text-[#252A30]">
                                  {railwayService.getStationLabel(interchange.stationCode)}
                                </span>
                              </div>
                              <span className="font-mono text-xs font-bold text-[#8C6300] tabular-nums">
                                WAIT {formatDuration(interchange.waitMinutes)} ({interchange.arrivalTime} → {interchange.departureTime} IST)
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    <div className="relative pl-7 pt-1 flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="absolute left-[2px] top-1.5 h-[18px] w-[18px] rounded-full bg-[#26734D] border-2 border-[#1C573A]"
                      />
                      <span className="px-2 py-0.5 rounded-[1px] bg-[#26734D] text-white font-board text-xs font-bold uppercase tracking-wider">
                        Final Destination: {searchQuery.to}
                      </span>
                      <span className="text-xs font-semibold text-[#4F5863]">
                        {railwayService.getStationLabel(searchQuery.to)}
                      </span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Reservation / Booking Confirmation Modal (Direct & Connecting) */}
      {reservationTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#102642]/75 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reserve-modal-title"
        >
          <div className="bg-white rounded-[2px] border-2 border-[#17365D] max-w-xl w-full overflow-hidden my-auto max-h-[92dvh] flex flex-col">
            <div className="bg-[#17365D] text-white px-6 py-4 flex items-start justify-between gap-4 border-b-4 border-[#E5B52B] shrink-0">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-widest text-[#E5B52B]">
                  {confirmedBooking
                    ? 'Booking Saved · Electronic Reservation Slip'
                    : reservationTarget.kind === 'connecting'
                    ? 'Book Combined Connecting Journey'
                    : 'Confirm Reservation Details'}
                </p>
                <h2
                  id="reserve-modal-title"
                  className="font-display text-2xl font-extrabold uppercase tracking-wide mt-0.5"
                >
                  {reservationTarget.title}
                </h2>
                <p className="font-mono text-[11px] text-[#EAE4D6] mt-0.5">
                  {reservationTarget.subtitle} · {formatDateDMY(searchQuery.date)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReservationTarget(null)}
                aria-label="Close reservation dialog"
                className="p-1 text-white/80 hover:text-[#E5B52B] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {confirmedBooking ? (
                <div className="space-y-4">
                  <div className="bg-[#E6F2EB] border-2 border-[#26734D] rounded-[2px] p-4 flex items-start gap-3">
                    <CheckCircle2 className="h-5 w-5 text-[#26734D] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-board text-xl font-bold text-[#17365D] uppercase">
                        PNR {confirmedBooking.pnr} · {confirmedBooking.status}
                      </p>
                      <p className="text-xs text-[#252A30] mt-0.5">
                        Saved to your passenger account on the SmartRail backend database.{' '}
                        {confirmedBooking.journeyType === 'connecting'
                          ? `Includes all ${confirmedBooking.legs?.length || 2} train legs and interchange stations.`
                          : `Coach ${confirmedBooking.coach} · Berth ${confirmedBooking.seats}.`}
                      </p>
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 gap-4 text-sm ticket-seam pt-4">
                    <div>
                      <dt className="font-mono text-[10px] uppercase text-[#4F5863]">Route</dt>
                      <dd className="font-board text-lg font-bold text-[#17365D]">
                        {confirmedBooking.originCode} → {confirmedBooking.destinationCode}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase text-[#4F5863]">Journey Date</dt>
                      <dd className="font-mono font-bold text-[#252A30] tabular-nums">
                        {formatDateDMY(confirmedBooking.journeyDate)}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase text-[#4F5863]">Passengers / Quota</dt>
                      <dd className="font-semibold text-[#252A30]">
                        {confirmedBooking.passengers} Pax · Quota {confirmedBooking.quota}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[10px] uppercase text-[#4F5863]">Total Demo Fare</dt>
                      <dd className="font-board text-2xl font-bold text-[#26734D] tabular-nums">
                        {formatCurrency(confirmedBooking.totalFare)}
                      </dd>
                    </div>
                  </dl>

                  <div className="bg-[#FCF4D9] border border-[#E5B52B] rounded-[2px] px-3 py-2 text-[11px] font-semibold text-[#252A30] text-center">
                    SmartRail Academic Demonstration Ticket – Not Valid for Official Railway Travel.
                  </div>

                  <div className="flex flex-wrap justify-between gap-2.5 pt-2 ticket-seam">
                    <button
                      type="button"
                      onClick={() => void downloadTicketPdf(confirmedBooking, stations)}
                      className="px-4 py-2 rounded-[2px] bg-[#17365D] hover:bg-[#204A7F] text-white font-display text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download PDF Ticket</span>
                    </button>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setViewingTicket(confirmedBooking);
                        }}
                        className="px-3.5 py-2 rounded-[2px] border-2 border-[#17365D] font-display text-xs font-bold uppercase text-[#17365D] hover:bg-[#FCF4D9] cursor-pointer"
                      >
                        View E-Ticket
                      </button>
                      {onOpenMyBookings && (
                        <button
                          type="button"
                          onClick={() => {
                            setReservationTarget(null);
                            onOpenMyBookings();
                          }}
                          className="px-3.5 py-2 rounded-[2px] border-2 border-[#BFB59E] font-display text-xs font-bold uppercase text-[#252A30] hover:bg-[#F4F0E6] cursor-pointer"
                        >
                          My Bookings
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const bookingId = confirmedBooking.id;
                          setReservationTarget(null);
                          onTrackBooking(bookingId);
                        }}
                        className="px-4 py-2 rounded-[2px] bg-[#26734D] text-white font-display text-xs font-bold uppercase tracking-wider hover:bg-[#1C573A] cursor-pointer"
                      >
                        Track Live
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Leg class selectors */}
                  <div className="space-y-2.5">
                    {reservationTarget.legs.map((leg, idx) => (
                      <div
                        key={`${leg.train.number}-${idx}`}
                        className="bg-[#F9F7F2] border border-[#CFC6B4] rounded-[2px] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-board text-sm font-bold text-[#17365D] uppercase">
                            {reservationTarget.legs.length > 1 ? `Leg ${idx + 1}: ` : ''}
                            {leg.train.number} · {leg.train.name}
                          </p>
                          <p className="font-mono text-[11px] text-[#4F5863]">
                            {leg.train.originCode} {leg.train.departureTime} →{' '}
                            {leg.train.destinationCode} {leg.train.arrivalTime} IST
                          </p>
                        </div>
                        <select
                          aria-label={`Travel class for train ${leg.train.number}`}
                          value={legClasses[idx] || leg.classType}
                          onChange={(e) =>
                            setLegClasses((prev) =>
                              prev.map((c, i) => (i === idx ? (e.target.value as TravelClass) : c))
                            )
                          }
                          className="h-9 px-2.5 rounded-[2px] border border-[#17365D]/40 bg-white text-xs font-semibold text-[#252A30]"
                        >
                          {leg.train.classes.map((cls) => (
                            <option key={cls.classType} value={cls.classType}>
                              {cls.classType} — {formatCurrency(cls.fare)} ({cls.availabilityLabel})
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>

                  {/* Quota */}
                  <div>
                    <label className="block font-mono text-[10px] font-bold uppercase text-[#17365D] mb-1">
                      Reservation Quota
                    </label>
                    <select
                      value={selectedQuota}
                      onChange={(e) => setSelectedQuota(e.target.value as 'GN' | 'TQ' | 'LD' | 'SS')}
                      className="w-full h-10 px-3 rounded-[2px] border border-[#17365D]/40 bg-[#F9F7F2] text-xs font-semibold text-[#252A30]"
                    >
                      <option value="GN">General (GN)</option>
                      <option value="TQ">Tatkal (TQ) — +₹100/pax per leg</option>
                      <option value="LD">Ladies (LD)</option>
                      <option value="SS">Senior Citizen (SS)</option>
                    </select>
                  </div>

                  {/* Passenger Details */}
                  <div className="space-y-2.5">
                    <p className="font-mono text-[10px] font-bold uppercase text-[#17365D]">
                      Passenger Details ({passengerForms.length} Passenger{passengerForms.length > 1 ? 's' : ''})
                    </p>
                    {passengerForms.map((pax, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-2 items-center bg-[#F4F0E6] border border-[#CFC6B4] rounded-[2px] p-2.5"
                      >
                        <input
                          type="text"
                          placeholder={`Passenger ${idx + 1} Full Name`}
                          value={pax.name}
                          onChange={(e) => updatePassengerField(idx, { name: e.target.value })}
                          className="col-span-6 h-9 px-2.5 rounded-[2px] border border-[#BFB59E] bg-white text-xs text-[#252A30]"
                        />
                        <input
                          type="number"
                          min={1}
                          max={120}
                          placeholder="Age"
                          value={pax.age}
                          onChange={(e) =>
                            updatePassengerField(idx, { age: Number(e.target.value) })
                          }
                          className="col-span-2 h-9 px-2 rounded-[2px] border border-[#BFB59E] bg-white text-xs font-mono text-[#252A30]"
                        />
                        <select
                          aria-label={`Gender for passenger ${idx + 1}`}
                          value={pax.gender}
                          onChange={(e) =>
                            updatePassengerField(idx, {
                              gender: e.target.value as 'Male' | 'Female' | 'Other',
                            })
                          }
                          className="col-span-4 h-9 px-2 rounded-[2px] border border-[#BFB59E] bg-white text-xs text-[#252A30]"
                        >
                          <option value="Female">Female</option>
                          <option value="Male">Male</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                    ))}
                  </div>

                  <label className="flex items-start gap-2.5 bg-[#F4F0E6] border border-[#CFC6B4] rounded-[2px] p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableSmartAlerts}
                      onChange={(e) => setEnableSmartAlerts(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#26734D] cursor-pointer"
                    />
                    <span className="text-xs text-[#252A30] leading-relaxed">
                      <strong>Enable Destination Alerts</strong> at 60, 30, and 10 minutes before arrival.
                    </span>
                  </label>

                  {bookingError && (
                    <div
                      role="alert"
                      className="bg-[#FBEAEA] border border-[#9B2C2C] rounded-[2px] p-3 text-xs font-medium text-[#9B2C2C]"
                    >
                      {bookingError}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-3 ticket-seam">
                    <div>
                      <p className="font-mono text-[10px] uppercase text-[#4F5863]">Total Demo Fare</p>
                      <p className="font-board text-3xl font-bold text-[#17365D] tabular-nums leading-none">
                        {formatCurrency(previewTotalFare)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setReservationTarget(null)}
                        className="px-4 py-2.5 rounded-[2px] border-2 border-[#BFB59E] font-display text-sm font-bold uppercase text-[#252A30] hover:bg-[#F4F0E6] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={bookingSubmitting}
                        onClick={() => void confirmReservation()}
                        className="px-5 py-2.5 rounded-[2px] bg-[#26734D] text-white font-display text-sm font-bold uppercase tracking-wider hover:bg-[#1C573A] disabled:opacity-50 cursor-pointer"
                      >
                        {bookingSubmitting ? 'Saving Booking...' : 'Confirm Booking'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {viewingTicket && (
        <ETicketModal
          booking={viewingTicket}
          stations={stations}
          onClose={() => setViewingTicket(null)}
        />
      )}
    </div>
  );
}
