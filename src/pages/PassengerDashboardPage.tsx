import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Compass,
  Download,
  GitBranch,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Radio,
  RefreshCw,
  Search,
  Ticket,
  X,
} from 'lucide-react';
import { formatCurrency, formatDateDMY, formatDuration } from '../data/seedData';
import { bookingApiService, PnrLookupResponse } from '../services/bookingApiService';
import { downloadTicketPdf } from '../services/ticketPdfService';
import { LiveTrackingSnapshot } from '../services/trackingEngine';
import {
  PageRoute,
  PassengerBooking,
  PassengerSection,
  SearchQuery,
  Station,
  UserProfile,
} from '../types/railway';
import { BrandMark } from '../components/ui/BrandMark';
import { StatusLabel } from '../components/ui/StatusLabel';
import { TrainSearchForm } from '../components/TrainSearchForm';
import { LiveJourneySection } from '../components/tracking/LiveJourneySection';
import { ETicketModal } from '../components/ETicketModal';
import { CancelBookingModal } from '../components/CancelBookingModal';

interface PassengerDashboardPageProps {
  user: UserProfile;
  stations: Station[];
  bookings: PassengerBooking[];
  activeSection: PassengerSection;
  searchQuery: SearchQuery;
  initialPnr?: string;
  trackedBookingId?: string;
  onSelectTrackedBooking: (bookingId: string) => void;
  onSyncTrackingSnapshot: (snapshot: LiveTrackingSnapshot) => void;
  onAskAssistant: (prompt: string) => void;
  onChangeSection: (section: PassengerSection) => void;
  onSearch: (query: SearchQuery) => void;
  onNavigate: (route: PageRoute) => void;
  onCancelBooking: (bookingId: string) => void;
  onBookingUpdated?: (updated: PassengerBooking) => void;
  onBookingsLoaded?: (serverBookings: PassengerBooking[]) => void;
  onSignOut: () => void;
  onSwitchToAdmin: () => void;
}

function isCancelEligible(status: PassengerBooking['status']): boolean {
  return status === 'Confirmed' || status === 'RAC' || status === 'Waitlisted';
}

function stationDisplay(code: string, stations: Station[]): string {
  const found = stations.find((s) => s.code === code);
  return found ? `${found.name} (${found.code})` : code;
}

export function PassengerDashboardPage({
  user,
  stations,
  bookings,
  activeSection,
  searchQuery,
  initialPnr,
  trackedBookingId,
  onSelectTrackedBooking,
  onSyncTrackingSnapshot,
  onAskAssistant,
  onChangeSection,
  onSearch,
  onNavigate,
  onCancelBooking,
  onBookingUpdated,
  onBookingsLoaded,
  onSignOut,
  onSwitchToAdmin,
}: PassengerDashboardPageProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [serverBookings, setServerBookings] = useState<PassengerBooking[] | null>(null);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [bookingsError, setBookingsError] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // PNR enquiry state (backed by live Express API)
  const [pnrInput, setPnrInput] = useState(initialPnr || '');
  const [quickPnrInput, setQuickPnrInput] = useState('');
  const [pnrLoading, setPnrLoading] = useState(false);
  const [pnrResponse, setPnrResponse] = useState<PnrLookupResponse | null>(null);

  // Modals
  const [ticketModal, setTicketModal] = useState<PassengerBooking | null>(null);
  const [pendingCancelBooking, setPendingCancelBooking] = useState<PassengerBooking | null>(null);

  const loadBookingsFromServer = useCallback(async () => {
    setLoadingBookings(true);
    setBookingsError('');
    try {
      const res = await bookingApiService.fetchMyBookings(user);
      if (res.ok) {
        setServerBookings(res.bookings);
        onBookingsLoaded?.(res.bookings);
      } else {
        setBookingsError(res.error || 'Could not sync bookings from the server.');
      }
    } finally {
      setLoadingBookings(false);
    }
  }, [user, onBookingsLoaded]);

  useEffect(() => {
    void loadBookingsFromServer();
  }, [user.id, activeSection === 'bookings' || activeSection === 'overview']);

  const runPnrLookup = useCallback(
    async (rawPnr: string) => {
      const cleaned = rawPnr.replace(/\s+/g, '');
      setPnrInput(cleaned);
      if (!cleaned) {
        setPnrResponse(null);
        return;
      }
      setPnrLoading(true);
      setPnrResponse(null);
      try {
        const res = await bookingApiService.lookupPnr(cleaned, user);
        setPnrResponse(res);
      } finally {
        setPnrLoading(false);
      }
    },
    [user]
  );

  useEffect(() => {
    if (initialPnr) {
      void runPnrLookup(initialPnr);
    }
  }, [initialPnr, runPnrLookup]);

  // Prefer server-authoritative bookings list once loaded
  const userBookings = (
    serverBookings !== null ? serverBookings : bookings.filter((b) => b.userId === user.id)
  )
    .slice()
    .sort((a, b) => b.bookedAt.localeCompare(a.bookedAt) || b.id.localeCompare(a.id));

  const upcomingJourneys = userBookings.filter((b) => isCancelEligible(b.status));
  const completedJourneys = userBookings.filter((b) => b.status === 'Completed');
  const cancelledBookings = userBookings.filter((b) => b.status === 'Cancelled');
  const latestBooking = userBookings[0] || null;

  const handlePnrFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runPnrLookup(pnrInput);
  };

  const handleQuickPnrSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = quickPnrInput.replace(/\D/g, '');
    if (!cleaned) return;
    onChangeSection('pnr');
    void runPnrLookup(cleaned);
    setQuickPnrInput('');
  };

  const handleDownloadPdf = async (booking: PassengerBooking) => {
    if (downloadingId) return;
    setDownloadingId(booking.id);
    try {
      await downloadTicketPdf(booking, stations);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleCancelledSuccess = (updated: PassengerBooking) => {
    setPendingCancelBooking(null);
    setServerBookings((prev) => {
      if (!prev) return [updated];
      return prev.map((b) => (b.id === updated.id || b.pnr === updated.pnr ? updated : b));
    });
    if (ticketModal && (ticketModal.id === updated.id || ticketModal.pnr === updated.pnr)) {
      setTicketModal(updated);
    }
    if (
      pnrResponse?.booking &&
      (pnrResponse.booking.id === updated.id || pnrResponse.booking.pnr === updated.pnr)
    ) {
      setPnrResponse({
        ...pnrResponse,
        booking: updated,
        cancellationEstimate: undefined,
      });
    }
    onCancelBooking(updated.id);
    onBookingUpdated?.(updated);
  };

  const navLinks: { id: PassengerSection; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'bookings', label: 'My Bookings', icon: History },
    { id: 'pnr', label: 'PNR Enquiry', icon: Ticket },
    { id: 'live', label: 'Live Journey', icon: Radio },
    { id: 'search', label: 'Quick Search', icon: Search },
  ];

  const handleSelectNav = (id: PassengerSection) => {
    onChangeSection(id);
    setMobileMenuOpen(false);
  };

  const renderBookingCard = (booking: PassengerBooking) => {
    const isConnecting = Boolean(booking.legs && booking.legs.length > 1);
    const eligibleToCancel = isCancelEligible(booking.status);
    const isDownloading = downloadingId === booking.id;

    return (
      <article
        key={booking.id}
        className="bg-white rounded-[2px] border border-[#BFB59E] overflow-hidden flex flex-col justify-between"
      >
        {/* Top strip */}
        <div
          className={`px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-white ${
            booking.status === 'Cancelled' ? 'bg-[#6E2626]' : 'bg-[#17365D]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono font-bold text-[#E5B52B] tabular-nums">
              PNR {booking.pnr}
            </span>
            {isConnecting && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#E5B52B]/20 border border-[#E5B52B] font-mono text-[10px] font-bold text-[#FCF4D9]">
                <GitBranch className="h-3 w-3" />
                {booking.legs!.length} Legs
              </span>
            )}
          </div>
          <StatusLabel status={booking.status} />
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-board text-xl font-bold text-[#17365D] uppercase tracking-[0.02em] leading-tight">
                {booking.trainNumber} · {booking.trainName}
              </h3>
              <p className="font-mono text-xs text-[#4F5863] mt-0.5 tabular-nums">
                Date {formatDateDMY(booking.journeyDate)} · Class {booking.classType} ·{' '}
                {booking.passengers} {booking.passengers === 1 ? 'Passenger' : 'Passengers'} · Quota{' '}
                {booking.quota}
              </p>
            </div>
            <div className="sm:text-right shrink-0">
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#4F5863]">
                Total Fare (Demo)
              </p>
              <p className="font-board text-xl font-bold text-[#17365D] tabular-nums">
                {formatCurrency(booking.totalFare)}
              </p>
            </div>
          </div>

          {/* Route Box */}
          <div className="bg-[#F9F7F2] border border-[#CFC6B4] rounded-[2px] px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-lg font-bold text-[#17365D] tabular-nums leading-none">
                {booking.departureTime} <span className="text-[11px] font-normal">IST</span>
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-[#252A30] truncate">
                <span className="px-1.5 py-0.5 bg-[#FCF4D9] border border-[#E5B52B] font-mono text-[10px] font-bold text-[#252A30] rounded-[2px] shrink-0">
                  {booking.originCode}
                </span>
                <span className="truncate">{stationDisplay(booking.originCode, stations)}</span>
              </p>
            </div>
            <ArrowRight className="h-4 w-4 text-[#17365D] shrink-0" />
            <div className="text-right min-w-0">
              <p className="font-mono text-lg font-bold text-[#17365D] tabular-nums leading-none">
                {booking.arrivalTime} <span className="text-[11px] font-normal">IST</span>
              </p>
              <p className="mt-1 flex items-center justify-end gap-1.5 text-xs text-[#252A30] truncate">
                <span className="truncate">
                  {stationDisplay(booking.destinationCode, stations)}
                </span>
                <span className="px-1.5 py-0.5 bg-[#E6F2EB] border border-[#26734D] font-mono text-[10px] font-bold text-[#1C573A] rounded-[2px] shrink-0">
                  {booking.destinationCode}
                </span>
              </p>
            </div>
          </div>

          {/* Connecting Interchanges Summary */}
          {isConnecting && booking.interchanges && booking.interchanges.length > 0 && (
            <div className="px-3 py-2 bg-[#FCF4D9] border border-[#E5B52B] rounded-[2px] text-[11px] text-[#252A30]">
              <span className="font-mono font-bold uppercase text-[#8C6300]">
                Interchange{booking.interchanges.length > 1 ? 's' : ''}:{' '}
              </span>
              {booking.interchanges
                .map(
                  (ic) =>
                    `${ic.stationCode} (${ic.arrivalTime}–${ic.departureTime} IST, ${formatDuration(
                      ic.waitMinutes
                    )} wait)`
                )
                .join(' · ')}
            </div>
          )}

          {/* Coach / Seat / Boarding summary */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4F5863]">
            <span>
              <strong className="text-[#17365D]">Coach / Seat:</strong>{' '}
              <span className="font-mono">{booking.coach} · {booking.seats}</span>
            </span>
            <span>
              <strong className="text-[#17365D]">Platform:</strong> {booking.platform}
            </span>
            {booking.boardingStationCode && booking.boardingStationCode !== booking.originCode && (
              <span>
                <strong className="text-[#17365D]">Boarding:</strong>{' '}
                <span className="font-mono">{booking.boardingStationCode}</span>
              </span>
            )}
          </div>

          {/* Cancellation record summary */}
          {booking.status === 'Cancelled' && booking.cancellation && (
            <div className="px-3.5 py-2.5 bg-[#FBEAEA] border border-[#9B2C2C]/40 rounded-[2px] text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#9B2C2C]">
                  Cancelled · Simulated Refund Estimate:{' '}
                  <span className="font-mono">
                    {formatCurrency(booking.cancellation.estimatedRefund)}
                  </span>
                </span>
                <span className="font-mono text-[10px] font-semibold text-[#6E2626]">
                  Charge: {formatCurrency(booking.cancellation.cancellationCharge)}
                </span>
              </div>
              <p className="text-[11px] text-[#6E2626]">
                {booking.cancellation.refundStatus} · Reason: {booking.cancellation.reason}
              </p>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="px-4 sm:px-5 py-3 bg-[#F9F7F2] border-t border-dashed border-[#BFB59E] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTicketModal(booking)}
              className="px-3 py-1.5 rounded-[2px] bg-[#17365D] hover:bg-[#204A7F] text-white font-board text-xs font-bold uppercase tracking-[0.05em] cursor-pointer"
            >
              View Ticket
            </button>
            <button
              type="button"
              disabled={isDownloading}
              onClick={() => void handleDownloadPdf(booking)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border border-[#17365D] bg-white hover:bg-[#FCF4D9] disabled:opacity-50 text-[#17365D] font-board text-xs font-bold uppercase tracking-[0.05em] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isDownloading ? 'Generating...' : 'PDF Ticket'}</span>
            </button>
            {eligibleToCancel && (
              <button
                type="button"
                onClick={() => {
                  onSelectTrackedBooking(booking.id);
                  onChangeSection('live');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] text-white font-board text-xs font-bold uppercase tracking-[0.05em] cursor-pointer"
              >
                <Radio className="h-3.5 w-3.5" />
                <span>Track Live</span>
              </button>
            )}
          </div>

          {eligibleToCancel && (
            <button
              type="button"
              onClick={() => setPendingCancelBooking(booking)}
              className="px-3 py-1.5 rounded-[2px] border border-[#9B2C2C] bg-white hover:bg-[#FBEAEA] text-[#9B2C2C] font-board text-xs font-bold uppercase tracking-[0.05em] cursor-pointer"
            >
              Cancel Booking
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="min-h-screen bg-[#F4F0E6] text-[#252A30] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r-2 border-[#17365D]/20 justify-between">
        <div>
          <div className="h-16 px-6 flex items-center bg-[#17365D] border-b-[3px] border-[#E5B52B]">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="cursor-pointer"
            >
              <BrandMark variant="light" />
            </button>
          </div>

          <div className="px-4 py-6">
            <p className="px-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#4F5863] mb-2">
              Passenger Desk
            </p>
            <nav className="space-y-1" aria-label="Passenger dashboard navigation">
              {navLinks.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-[2px] text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#17365D] text-white border-l-4 border-[#E5B52B]'
                        : 'text-[#252A30] hover:bg-[#EAE4D6] hover:text-[#17365D] border-l-4 border-transparent'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="whitespace-nowrap">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="mt-8 pt-6 border-t border-[#CFC6B4] space-y-1">
              <p className="px-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#4F5863] mb-2">
                Network
              </p>
              <button
                type="button"
                onClick={() => onNavigate('explore')}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-[2px] text-sm font-medium text-[#252A30] hover:bg-[#EAE4D6] hover:text-[#17365D] transition-colors cursor-pointer"
              >
                <Compass className="h-4 w-4 shrink-0" />
                <span>Explore Trains</span>
              </button>
              <button
                type="button"
                onClick={onSwitchToAdmin}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-[2px] text-sm font-semibold text-[#26734D] hover:bg-[#E6F2EB] transition-colors cursor-pointer"
              >
                <ArrowRight className="h-4 w-4 shrink-0" />
                <span>Admin Console</span>
              </button>
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-[#CFC6B4] bg-[#F9F7F2]">
          <div className="px-2 mb-3">
            <p className="text-sm font-bold text-[#17365D] truncate">{user.fullName}</p>
            <p className="text-xs text-[#4F5863] truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-[2px] text-sm font-medium text-[#252A30] hover:bg-[#FBEAEA] hover:text-[#9B2C2C] transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b-[3px] border-[#E5B52B] px-5 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden p-2 rounded-[2px] text-[#17365D] hover:bg-[#EAE4D6] cursor-pointer"
              aria-label="Toggle dashboard navigation"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <div className="text-sm text-[#4F5863] truncate">
              <span className="font-mono text-xs uppercase tracking-wider">Passenger</span>
              <span className="mx-2" aria-hidden="true">/</span>
              <span className="font-board text-lg font-bold uppercase tracking-[0.04em] text-[#17365D]">
                {navLinks.find((n) => n.id === activeSection)?.label}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('explore')}
            className="px-4 py-2 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] text-white font-board text-xs sm:text-sm font-bold uppercase tracking-[0.06em] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            Book New Journey
          </button>
        </header>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-white border-b-2 border-[#17365D] px-5 py-4 space-y-1">
            {navLinks.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`w-full text-left px-3 py-2.5 rounded-[2px] text-sm font-semibold ${
                  activeSection === item.id
                    ? 'bg-[#17365D] text-white border-l-4 border-[#E5B52B]'
                    : 'text-[#252A30] hover:bg-[#EAE4D6]'
                }`}
              >
                {item.label}
              </button>
            ))}
            <div className="pt-3 mt-2 border-t border-[#CFC6B4] flex items-center justify-between">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="text-sm font-semibold text-[#17365D]"
              >
                Home
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="text-sm font-semibold text-[#9B2C2C]"
              >
                Sign Out
              </button>
            </div>
          </div>
        )}

        {/* Viewport Body */}
        <main className="p-5 sm:p-8 max-w-[1180px] w-full mx-auto space-y-8">
          {/* OVERVIEW */}
          {activeSection === 'overview' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#CFC6B4] pb-5">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-[#8C6300] font-semibold">
                    Passenger Reservation Ledger
                  </p>
                  <h1 className="font-board text-3xl sm:text-4xl font-bold uppercase tracking-[0.02em] text-[#17365D] mt-0.5">
                    Welcome back, {user.fullName.split(' ')[0]}
                  </h1>
                  <p className="text-sm text-[#4F5863] mt-1">
                    {upcomingJourneys.length > 0
                      ? `Your next departure is ${upcomingJourneys[0].trainName} (${upcomingJourneys[0].trainNumber}) on ${formatDateDMY(upcomingJourneys[0].journeyDate)}.`
                      : 'Search available Indian corridors to plan your next railway journey.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeSection('bookings')}
                  className="font-board text-sm font-bold uppercase tracking-[0.05em] text-[#17365D] hover:text-[#26734D] underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open My Bookings →
                </button>
              </div>

              {/* Metric Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-[2px] border border-[#BFB59E] border-t-4 border-t-[#17365D] p-5">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-[#4F5863]">
                    Upcoming Journeys
                  </p>
                  <p className="font-board text-4xl font-bold text-[#17365D] tabular-nums mt-1.5">
                    {upcomingJourneys.length}
                  </p>
                </div>
                <div className="bg-white rounded-[2px] border border-[#BFB59E] border-t-4 border-t-[#26734D] p-5">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-[#4F5863]">
                    Completed Trips
                  </p>
                  <p className="font-board text-4xl font-bold text-[#17365D] tabular-nums mt-1.5">
                    {completedJourneys.length}
                  </p>
                </div>
                <div className="bg-white rounded-[2px] border border-[#BFB59E] border-t-4 border-t-[#17365D] p-5">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-[#4F5863]">
                    Total Bookings
                  </p>
                  <p className="font-board text-4xl font-bold text-[#17365D] tabular-nums mt-1.5">
                    {userBookings.length}
                  </p>
                </div>
                <div className="bg-white rounded-[2px] border border-[#BFB59E] border-t-4 border-t-[#E5B52B] p-5">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-[#4F5863]">
                    Latest PNR
                  </p>
                  {latestBooking ? (
                    <button
                      type="button"
                      onClick={() => {
                        onChangeSection('pnr');
                        void runPnrLookup(latestBooking.pnr);
                      }}
                      className="mt-2 font-mono text-lg sm:text-xl font-bold text-[#8C6300] hover:text-[#17365D] hover:underline tabular-nums cursor-pointer text-left"
                    >
                      {latestBooking.pnr}
                    </button>
                  ) : (
                    <p className="font-mono text-sm text-[#4F5863] mt-2.5">None yet</p>
                  )}
                </div>
              </div>

              {/* Upcoming Highlight Card + Quick PNR Enquiry */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2">
                  {upcomingJourneys.length > 0 ? (
                    <section className="h-full rounded-[2px] bg-[#252A30] border-2 border-[#1A1E23] border-l-[6px] border-l-[#E5B52B] text-white p-6 flex flex-col justify-between gap-5">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#E5B52B]">
                            Next Upcoming Journey · PNR {upcomingJourneys[0].pnr}
                          </p>
                          <StatusLabel status={upcomingJourneys[0].status} />
                        </div>
                        <h2 className="font-board text-2xl sm:text-3xl font-bold uppercase tracking-[0.03em]">
                          {upcomingJourneys[0].trainNumber} · {upcomingJourneys[0].trainName}
                        </h2>
                        <p className="text-sm text-[#EAE4D6] font-mono tabular-nums">
                          {upcomingJourneys[0].originCode} ({upcomingJourneys[0].departureTime} IST) →{' '}
                          {upcomingJourneys[0].destinationCode} ({upcomingJourneys[0].arrivalTime} IST) ·{' '}
                          {formatDateDMY(upcomingJourneys[0].journeyDate)}
                        </p>
                        <p className="text-xs text-[#CFC6B4]">
                          Class {upcomingJourneys[0].classType} · Coach {upcomingJourneys[0].coach} · Seat{' '}
                          {upcomingJourneys[0].seats} · {upcomingJourneys[0].platform}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setTicketModal(upcomingJourneys[0])}
                          className="px-4 py-2 rounded-[2px] bg-white hover:bg-[#FCF4D9] text-[#17365D] font-board text-xs sm:text-sm font-bold uppercase tracking-[0.06em] cursor-pointer"
                        >
                          View E-Ticket
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownloadPdf(upcomingJourneys[0])}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#E5B52B] hover:bg-[#D1A322] text-[#252A30] font-board text-xs sm:text-sm font-bold uppercase tracking-[0.06em] cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTrackedBooking(upcomingJourneys[0].id);
                            onChangeSection('live');
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] text-white font-board text-xs sm:text-sm font-bold uppercase tracking-[0.06em] cursor-pointer"
                        >
                          <Radio className="h-3.5 w-3.5" />
                          <span>Track Live</span>
                        </button>
                      </div>
                    </section>
                  ) : (
                    <section className="h-full bg-white rounded-[2px] border border-[#BFB59E] p-6 flex flex-col justify-center items-start gap-3">
                      <h2 className="font-board text-2xl font-bold uppercase text-[#17365D]">
                        No Upcoming Journeys
                      </h2>
                      <p className="text-sm text-[#4F5863]">
                        Search direct and connecting Indian Railway trains to create a demonstration reservation.
                      </p>
                      <button
                        type="button"
                        onClick={() => onNavigate('explore')}
                        className="px-5 py-2 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] text-white font-board text-sm font-bold uppercase tracking-[0.06em] cursor-pointer"
                      >
                        Explore Trains
                      </button>
                    </section>
                  )}
                </div>

                {/* Quick PNR Enquiry Card */}
                <section className="bg-white rounded-[2px] border-2 border-[#17365D] p-5 flex flex-col justify-between gap-4">
                  <div>
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8C6300]">
                      Instant Verification
                    </p>
                    <h2 className="font-board text-xl font-bold uppercase tracking-[0.03em] text-[#17365D] mt-0.5">
                      Quick PNR Enquiry
                    </h2>
                    <p className="text-xs text-[#4F5863] mt-1">
                      Look up coach, seat, status, and downloadable PDF ticket by 10-digit PNR.
                    </p>
                  </div>
                  <form onSubmit={handleQuickPnrSubmit} className="space-y-2.5">
                    <input
                      type="text"
                      maxLength={10}
                      value={quickPnrInput}
                      onChange={(e) => setQuickPnrInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="10-digit PNR number"
                      aria-label="Quick 10-digit PNR lookup"
                      className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] font-mono text-sm text-[#17365D] focus:bg-white focus:border-[#17365D]"
                    />
                    <button
                      type="submit"
                      disabled={quickPnrInput.length !== 10}
                      className="w-full h-10 rounded-[2px] bg-[#17365D] hover:bg-[#204A7F] disabled:opacity-40 text-white font-board text-xs font-bold uppercase tracking-[0.06em] cursor-pointer"
                    >
                      Check PNR Status
                    </button>
                  </form>
                </section>
              </div>

              {/* Recent Booking History */}
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-board text-xl font-bold uppercase tracking-[0.03em] text-[#17365D]">
                    Recent Booking History
                  </h2>
                  <button
                    type="button"
                    onClick={() => onChangeSection('bookings')}
                    className="text-xs font-semibold text-[#17365D] hover:text-[#26734D] underline underline-offset-2 cursor-pointer"
                  >
                    Manage all bookings
                  </button>
                </div>

                {userBookings.length === 0 ? (
                  <div className="bg-white rounded-[2px] border border-[#BFB59E] p-8 text-center text-sm text-[#4F5863]">
                    No reservations found under this account yet.
                  </div>
                ) : (
                  <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-[#252A30] border-b-2 border-[#E5B52B] font-board text-xs font-bold uppercase tracking-[0.06em] text-[#E5B52B]">
                            <th className="py-2.5 px-4">PNR</th>
                            <th className="py-2.5 px-4">Train &amp; Route</th>
                            <th className="py-2.5 px-4">Date</th>
                            <th className="py-2.5 px-4">Status</th>
                            <th className="py-2.5 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EAE4D6] text-xs sm:text-sm">
                          {userBookings.slice(0, 5).map((b) => (
                            <tr key={b.id} className="hover:bg-[#F9F7F2]">
                              <td className="py-3 px-4 font-mono font-bold text-[#17365D] whitespace-nowrap">
                                {b.pnr}
                              </td>
                              <td className="py-3 px-4">
                                <span className="font-semibold text-[#17365D]">{b.trainName}</span>
                                <span className="block text-[11px] font-mono text-[#4F5863]">
                                  {b.originCode} → {b.destinationCode} · {b.classType}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                                {formatDateDMY(b.journeyDate)}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <StatusLabel status={b.status} />
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                                <button
                                  type="button"
                                  onClick={() => setTicketModal(b)}
                                  className="text-xs font-semibold text-[#17365D] hover:underline cursor-pointer"
                                >
                                  Ticket
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDownloadPdf(b)}
                                  className="text-xs font-semibold text-[#26734D] hover:underline cursor-pointer"
                                >
                                  PDF
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>

              {/* Quick Train Search */}
              <section>
                <h2 className="font-board text-xl font-bold uppercase tracking-[0.03em] text-[#17365D] mb-3">
                  Quick Train Search
                </h2>
                <TrainSearchForm
                  stations={stations}
                  initialQuery={searchQuery}
                  onSearch={onSearch}
                  variant="compact"
                />
              </section>
            </>
          )}

          {/* MY BOOKINGS (3 Separate Sections) */}
          {activeSection === 'bookings' && (
            <section className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#CFC6B4] pb-5">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-[#8C6300] font-semibold">
                    Verified Account Reservations
                  </p>
                  <h1 className="font-board text-3xl sm:text-4xl font-bold uppercase tracking-[0.02em] text-[#17365D] mt-0.5">
                    My Bookings
                  </h1>
                  <p className="text-sm text-[#4F5863] mt-1">
                    View e-tickets, download PDF slips, track active trains, or request simulated cancellations.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={loadingBookings}
                  onClick={() => void loadBookingsFromServer()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-[2px] border border-[#17365D] bg-white hover:bg-[#FCF4D9] disabled:opacity-50 text-[#17365D] font-board text-xs font-bold uppercase tracking-[0.06em] self-start cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingBookings ? 'animate-spin' : ''}`} />
                  <span>{loadingBookings ? 'Refreshing...' : 'Refresh'}</span>
                </button>
              </div>

              {bookingsError && (
                <div className="bg-[#FBEAEA] border border-[#9B2C2C] rounded-[2px] p-4 text-xs text-[#9B2C2C] flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{bookingsError}</span>
                </div>
              )}

              {/* Section 1: Upcoming Journeys */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-l-4 border-[#26734D] pl-3">
                  <h2 className="font-board text-2xl font-bold uppercase tracking-[0.03em] text-[#17365D]">
                    Upcoming Journeys ({upcomingJourneys.length})
                  </h2>
                </div>
                {upcomingJourneys.length === 0 ? (
                  <div className="bg-white rounded-[2px] border border-[#BFB59E] p-6 text-sm text-[#4F5863] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span>You have no upcoming Confirmed, RAC, or Waitlisted bookings.</span>
                    <button
                      type="button"
                      onClick={() => onNavigate('explore')}
                      className="px-4 py-2 rounded-[2px] bg-[#26734D] text-white font-board text-xs font-bold uppercase tracking-[0.06em] self-start cursor-pointer"
                    >
                      Search Trains
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4">
                    {upcomingJourneys.map(renderBookingCard)}
                  </div>
                )}
              </div>

              {/* Section 2: Completed Journeys */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-l-4 border-[#17365D] pl-3">
                  <h2 className="font-board text-2xl font-bold uppercase tracking-[0.03em] text-[#17365D]">
                    Completed Journeys ({completedJourneys.length})
                  </h2>
                </div>
                {completedJourneys.length === 0 ? (
                  <div className="bg-white rounded-[2px] border border-[#BFB59E] p-6 text-sm text-[#4F5863]">
                    No completed journeys are recorded in your history yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4">
                    {completedJourneys.map(renderBookingCard)}
                  </div>
                )}
              </div>

              {/* Section 3: Cancelled Bookings */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-l-4 border-[#9B2C2C] pl-3">
                  <h2 className="font-board text-2xl font-bold uppercase tracking-[0.03em] text-[#17365D]">
                    Cancelled Bookings ({cancelledBookings.length})
                  </h2>
                </div>
                {cancelledBookings.length === 0 ? (
                  <div className="bg-white rounded-[2px] border border-[#BFB59E] p-6 text-sm text-[#4F5863]">
                    You have no cancelled reservations.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4">
                    {cancelledBookings.map(renderBookingCard)}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* PNR ENQUIRY (Real Backend API) */}
          {activeSection === 'pnr' && (
            <section className="space-y-6 max-w-3xl">
              <div className="border-b border-[#CFC6B4] pb-4">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[#8C6300] font-semibold">
                  Live Database Verification
                </p>
                <h1 className="font-board text-3xl sm:text-4xl font-bold uppercase tracking-[0.02em] text-[#17365D] mt-0.5">
                  PNR Enquiry
                </h1>
                <p className="text-sm text-[#4F5863] mt-1">
                  Enter a 10-digit SmartRail PNR number to retrieve booking status, passenger chart details, coach/seat allocation, fare breakdown, and cancellation records directly from the backend database.
                </p>
              </div>

              <form
                onSubmit={handlePnrFormSubmit}
                className="bg-white rounded-[2px] border-2 border-[#17365D] p-5 flex flex-col sm:flex-row gap-3"
              >
                <input
                  type="text"
                  maxLength={10}
                  value={pnrInput}
                  onChange={(e) => setPnrInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="Enter 10-digit PNR (e.g. 4528193047)"
                  aria-label="10-digit PNR number"
                  className="flex-1 h-11 px-4 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] font-mono text-sm text-[#17365D] focus:bg-white focus:border-[#17365D]"
                />
                <button
                  type="submit"
                  disabled={pnrLoading}
                  className="h-11 px-6 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] disabled:opacity-50 text-white font-board text-sm font-bold uppercase tracking-[0.06em] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {pnrLoading ? 'Checking...' : 'Check PNR Status'}
                </button>
              </form>

              {userBookings.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#4F5863]">
                  <span>Your recent PNRs:</span>
                  {userBookings.slice(0, 4).map((b) => (
                    <button
                      key={b.pnr}
                      type="button"
                      onClick={() => void runPnrLookup(b.pnr)}
                      className="px-2 py-0.5 bg-[#FCF4D9] border border-[#E5B52B] rounded-[2px] font-mono font-bold text-[#252A30] hover:bg-[#E5B52B]/30 cursor-pointer"
                    >
                      {b.pnr}
                    </button>
                  ))}
                </div>
              )}

              {pnrResponse && !pnrResponse.ok && (
                <div className="bg-white rounded-[2px] border-2 border-[#9B2C2C] p-5 text-sm text-[#9B2C2C] space-y-1">
                  <p className="font-bold uppercase font-board tracking-wide text-base">
                    {pnrResponse.errorCode === 'INVALID_PNR'
                      ? 'Invalid PNR Format'
                      : pnrResponse.errorCode === 'FORBIDDEN'
                      ? 'Access Denied'
                      : pnrResponse.errorCode === 'AUTH_REQUIRED'
                      ? 'Sign In Required'
                      : 'PNR Not Found'}
                  </p>
                  <p className="text-xs sm:text-sm text-[#6E2626]">{pnrResponse.error}</p>
                </div>
              )}

              {pnrResponse?.ok && pnrResponse.booking && (() => {
                const b = pnrResponse.booking;
                const legs = b.legs && b.legs.length > 0 ? b.legs : [];
                const paxRows =
                  b.passengerDetails && b.passengerDetails.length > 0
                    ? b.passengerDetails
                    : [{ name: b.passengerName, age: 0, gender: 'Other' as const }];
                const fb = b.fareBreakdown || {
                  baseFare: b.totalFare,
                  reservationCharge: 0,
                  tatkalCharge: 0,
                  simulatedGst: 0,
                  totalFare: b.totalFare,
                };
                return (
                  <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
                    <div className="bg-[#17365D] border-b-[3px] border-[#E5B52B] px-6 py-4 flex flex-wrap items-start justify-between gap-4 text-white">
                      <div>
                        <p className="font-mono text-xs text-[#E5B52B]">
                          PNR {b.pnr} · Verified Record
                        </p>
                        <h2 className="font-board text-2xl font-bold uppercase tracking-[0.03em] mt-0.5">
                          {b.trainNumber} · {b.trainName}
                        </h2>
                      </div>
                      <StatusLabel status={b.status} />
                    </div>

                    <div className="p-6 space-y-5">
                      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
                        <div>
                          <dt className="font-mono text-[10px] uppercase tracking-wider text-[#4F5863]">
                            Journey Date
                          </dt>
                          <dd className="font-mono font-bold text-[#17365D] tabular-nums mt-0.5">
                            {formatDateDMY(b.journeyDate)}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono text-[10px] uppercase tracking-wider text-[#4F5863]">
                            Boarding Station
                          </dt>
                          <dd className="font-bold text-[#17365D] mt-0.5">
                            {stationDisplay(b.boardingStationCode || b.originCode, stations)}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono text-[10px] uppercase tracking-wider text-[#4F5863]">
                            Destination Station
                          </dt>
                          <dd className="font-bold text-[#17365D] mt-0.5">
                            {stationDisplay(b.destinationCode, stations)}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono text-[10px] uppercase tracking-wider text-[#4F5863]">
                            Schedule (IST)
                          </dt>
                          <dd className="font-mono font-bold text-[#17365D] tabular-nums mt-0.5">
                            {b.departureTime} – {b.arrivalTime}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono text-[10px] uppercase tracking-wider text-[#4F5863]">
                            Class / Coach / Seat
                          </dt>
                          <dd className="font-mono font-bold text-[#17365D] mt-0.5">
                            {b.classType} · {b.coach} · {b.seats}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono text-[10px] uppercase tracking-wider text-[#4F5863]">
                            Platform / Quota
                          </dt>
                          <dd className="font-bold text-[#17365D] mt-0.5">
                            {b.platform} · {b.quota}
                          </dd>
                        </div>
                      </dl>

                      {/* Multi-leg connecting itinerary */}
                      {legs.length > 1 && (
                        <div className="space-y-2 border-t border-[#EAE4D6] pt-4">
                          <h3 className="font-board text-base font-bold uppercase text-[#17365D] flex items-center gap-1.5">
                            <GitBranch className="h-4 w-4 text-[#8C6300]" />
                            Connecting Journey Legs ({legs.length})
                          </h3>
                          {legs.map((leg, i) => {
                            const ic = b.interchanges?.[i];
                            return (
                              <div key={`${leg.trainNumber}-${i}`} className="space-y-2">
                                <div className="bg-[#F9F7F2] border border-[#CFC6B4] rounded-[2px] p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                  <div>
                                    <p className="font-bold text-[#17365D]">
                                      Leg {i + 1}: {leg.trainNumber} · {leg.trainName}
                                    </p>
                                    <p className="font-mono text-[#4F5863] mt-0.5 tabular-nums">
                                      {leg.originCode} {leg.departureTime} → {leg.destinationCode}{' '}
                                      {leg.arrivalTime} IST · {formatDuration(leg.durationMinutes)}
                                    </p>
                                  </div>
                                  <div className="sm:text-right font-mono text-[#17365D]">
                                    <p className="font-bold">
                                      {leg.classType} · Coach {leg.coach}
                                    </p>
                                    <p className="text-[11px] text-[#4F5863]">{leg.seats}</p>
                                  </div>
                                </div>
                                {ic && (
                                  <div className="bg-[#FCF4D9] border border-[#E5B52B] rounded-[2px] px-3 py-1.5 text-[11px] font-medium text-[#8C6300]">
                                    Interchange at {stationDisplay(ic.stationCode, stations)} ·
                                    Arrive {ic.arrivalTime} / Depart {ic.departureTime} IST (Wait{' '}
                                    {formatDuration(ic.waitMinutes)})
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Passengers Table */}
                      <div className="border-t border-[#EAE4D6] pt-4">
                        <h3 className="font-board text-base font-bold uppercase text-[#17365D] mb-2">
                          Passenger Information ({b.passengers})
                        </h3>
                        <div className="overflow-x-auto border border-[#CFC6B4] rounded-[2px]">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-[#EAE4D6] font-mono uppercase text-[10px] text-[#252A30]">
                              <tr>
                                <th className="py-2 px-3">#</th>
                                <th className="py-2 px-3">Name</th>
                                <th className="py-2 px-3">Age / Gender</th>
                                <th className="py-2 px-3">Booking Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#EAE4D6]">
                              {paxRows.map((p, idx) => (
                                <tr key={`${p.name}-${idx}`}>
                                  <td className="py-2 px-3 font-mono">{idx + 1}</td>
                                  <td className="py-2 px-3 font-semibold text-[#17365D]">
                                    {p.name}
                                  </td>
                                  <td className="py-2 px-3 font-mono">
                                    {p.age > 0 ? `${p.age} / ` : ''}
                                    {p.gender}
                                  </td>
                                  <td className="py-2 px-3 font-mono">{b.status}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Fare Breakdown */}
                      <div className="border-t border-[#EAE4D6] pt-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs bg-[#F9F7F2] p-3 rounded-[2px] border border-[#CFC6B4]">
                        <div>
                          <span className="block text-[10px] font-mono uppercase text-[#4F5863]">
                            Base Fare
                          </span>
                          <span className="font-mono font-bold text-[#17365D]">
                            {formatCurrency(fb.baseFare)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-mono uppercase text-[#4F5863]">
                            Reservation
                          </span>
                          <span className="font-mono font-bold text-[#17365D]">
                            {formatCurrency(fb.reservationCharge)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-mono uppercase text-[#4F5863]">
                            Tatkal Fee
                          </span>
                          <span className="font-mono font-bold text-[#17365D]">
                            {formatCurrency(fb.tatkalCharge)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-mono uppercase text-[#4F5863]">
                            Sim. GST (5%)
                          </span>
                          <span className="font-mono font-bold text-[#17365D]">
                            {formatCurrency(fb.simulatedGst)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-mono uppercase text-[#4F5863]">
                            Total Fare
                          </span>
                          <span className="font-mono font-bold text-[#26734D]">
                            {formatCurrency(fb.totalFare)}
                          </span>
                        </div>
                      </div>

                      {/* Cancellation Record if cancelled */}
                      {b.cancellation && (
                        <div className="bg-[#FBEAEA] border border-[#9B2C2C] rounded-[2px] p-4 text-xs space-y-1">
                          <p className="font-board text-sm font-bold uppercase text-[#9B2C2C]">
                            Cancellation Record (Simulated)
                          </p>
                          <p className="text-[#6E2626]">
                            Original Fare: <strong className="font-mono">{formatCurrency(b.totalFare)}</strong> ·
                            Cancellation Charge: <strong className="font-mono">{formatCurrency(b.cancellation.cancellationCharge)}</strong> ·
                            Estimated Refund: <strong className="font-mono">{formatCurrency(b.cancellation.estimatedRefund)}</strong>
                          </p>
                          <p className="text-[#6E2626]">
                            Status: <strong>{b.cancellation.refundStatus}</strong> · Rule: {b.cancellation.refundRuleApplied}
                          </p>
                          <p className="text-[#6E2626]">
                            Reason: {b.cancellation.reason} · Recorded: {b.cancellation.cancelledAt}
                          </p>
                        </div>
                      )}

                      {/* Live Tracking Status Snippet */}
                      {pnrResponse.liveTracking && b.status !== 'Cancelled' && (
                        <div className="bg-[#E6F2EB] border border-[#26734D] rounded-[2px] p-3.5 text-xs text-[#1C573A] flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <strong>Live (Simulated):</strong> {pnrResponse.liveTracking.currentLocation} · Next:{' '}
                            {pnrResponse.liveTracking.nextStation} · {pnrResponse.liveTracking.delayStatus}
                          </span>
                          <span className="font-mono font-semibold">
                            ETA {pnrResponse.liveTracking.estimatedArrivalIST}
                          </span>
                        </div>
                      )}

                      {/* Actions */}
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => setTicketModal(b)}
                          className="px-4 py-2 rounded-[2px] bg-[#17365D] hover:bg-[#204A7F] text-white font-board text-xs font-bold uppercase tracking-[0.06em] cursor-pointer"
                        >
                          View E-Ticket
                        </button>
                        <button
                          type="button"
                          disabled={downloadingId === b.id}
                          onClick={() => void handleDownloadPdf(b)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] border border-[#17365D] bg-white hover:bg-[#FCF4D9] text-[#17365D] font-board text-xs font-bold uppercase tracking-[0.06em] cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>{downloadingId === b.id ? 'Generating...' : 'Download PDF'}</span>
                        </button>
                        {isCancelEligible(b.status) && (
                          <button
                            type="button"
                            onClick={() => setPendingCancelBooking(b)}
                            className="px-4 py-2 rounded-[2px] border border-[#9B2C2C] bg-white hover:bg-[#FBEAEA] text-[#9B2C2C] font-board text-xs font-bold uppercase tracking-[0.06em] cursor-pointer"
                          >
                            Cancel Booking
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </section>
          )}

          {/* LIVE JOURNEY */}
          {activeSection === 'live' && (
            <div className="space-y-4">
              <div className="bg-white border border-[#BFB59E] rounded-[2px] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#4F5863]">
                  Want the full multi-leg connecting view &amp; backend-persisted smart stop alerts?
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('live-tracking')}
                  className="font-board font-bold uppercase tracking-[0.06em] text-[#17365D] hover:text-[#26734D] underline cursor-pointer"
                >
                  Open /live-tracking Page →
                </button>
              </div>
              <LiveJourneySection
                bookings={userBookings}
                selectedBookingId={trackedBookingId}
                onSelectBooking={onSelectTrackedBooking}
                onSyncSnapshot={onSyncTrackingSnapshot}
                onAskAssistant={onAskAssistant}
              />
            </div>
          )}

          {/* QUICK SEARCH */}
          {activeSection === 'search' && (
            <section className="space-y-6">
              <div>
                <h1 className="font-board text-3xl font-bold uppercase tracking-[0.02em] text-[#17365D]">
                  Quick Train Search
                </h1>
                <p className="text-sm text-[#4F5863] mt-1">
                  Find your next departure and jump directly to available travel classes.
                </p>
              </div>
              <TrainSearchForm
                stations={stations}
                initialQuery={searchQuery}
                onSearch={onSearch}
                variant="compact"
              />
              <div className="bg-white rounded-[2px] border border-[#BFB59E] p-6">
                <h2 className="font-board text-base font-bold uppercase tracking-[0.04em] text-[#17365D] mb-3">
                  Popular Departure Shortcuts
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { label: 'SBC → MAS (Chennai)', from: 'SBC', to: 'MAS' },
                    { label: 'CSMT → NDLS (Delhi)', from: 'CSMT', to: 'NDLS' },
                    { label: 'MYS → NDLS (Connecting)', from: 'MYS', to: 'NDLS' },
                  ].map((r) => (
                    <button
                      key={r.label}
                      type="button"
                      onClick={() =>
                        onSearch({
                          from: r.from,
                          to: r.to,
                          date: searchQuery.date,
                          passengers: 1,
                        })
                      }
                      className="flex items-center justify-between px-4 py-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] hover:border-[#17365D] hover:bg-[#FCF4D9] text-sm font-semibold text-[#17365D] transition-colors cursor-pointer"
                    >
                      <span>{r.label}</span>
                      <ArrowRight className="h-4 w-4 text-[#26734D]" />
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Electronic Reservation Slip (ERS) Modal with QR & PDF */}
      {ticketModal && (
        <ETicketModal
          booking={ticketModal}
          stations={stations}
          onClose={() => setTicketModal(null)}
          onCancelClick={(booking) => {
            setTicketModal(null);
            setPendingCancelBooking(booking);
          }}
        />
      )}

      {/* Backend-Verified Cancellation & Simulated Refund Modal */}
      {pendingCancelBooking && (
        <CancelBookingModal
          booking={pendingCancelBooking}
          user={user}
          onClose={() => setPendingCancelBooking(null)}
          onCancelled={handleCancelledSuccess}
        />
      )}
    </div>
  );
}
