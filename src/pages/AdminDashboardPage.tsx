import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Armchair,
  ArrowLeft,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Edit3,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  TicketCheck,
  TrainFront,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { formatCurrency, formatDateDMY } from '../data/seedData';
import {
  AdminAuditLogEntry,
  AdminCancellationRecord,
  AdminOverviewData,
  AdminPassengerSummary,
  AdminSection,
  BookingStatus,
  ManagedRouteStop,
  ManagedTrainSchedule,
  PageRoute,
  PassengerBooking,
  Station,
  Train,
  TrainClassOption,
  TrainStatus,
  TrainType,
  UserProfile,
} from '../types/railway';
import { adminApiService } from '../services/adminApiService';
import { BrandMark } from '../components/ui/BrandMark';
import { StatusLabel } from '../components/ui/StatusLabel';
import {
  AdminBookingsPanel,
  CoachInventoryManager,
  RouteScheduleEditor,
} from '../components/admin/AdminOperationsPanels';

interface AdminDashboardPageProps {
  user: UserProfile | null;
  activeSection: AdminSection;
  onChangeSection: (section: AdminSection) => void;
  onNavigate: (route: PageRoute) => void;
  onSwitchToPassenger: () => void;
  onRequireAuth?: () => void;
  onSignOut: () => void;
  onDataMutated?: () => void;
}

export function AdminDashboardPage({
  user,
  activeSection,
  onChangeSection,
  onNavigate,
  onSwitchToPassenger,
  onRequireAuth,
  onSignOut,
  onDataMutated,
}: AdminDashboardPageProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [accessDenied, setAccessDenied] = useState(false);

  // Live backend database state
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [trains, setTrains] = useState<Train[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  const [schedules, setSchedules] = useState<ManagedTrainSchedule[]>([]);
  const [passengers, setPassengers] = useState<AdminPassengerSummary[]>([]);
  const [bookings, setBookings] = useState<PassengerBooking[]>([]);
  const [cancellations, setCancellations] = useState<AdminCancellationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogEntry[]>([]);

  // Search & filter state
  const [trainSearch, setTrainSearch] = useState('');
  const [trainTypeFilter, setTrainTypeFilter] = useState<TrainType | 'All'>('All');
  const [trainStatusFilter, setTrainStatusFilter] = useState<TrainStatus | 'All'>('All');
  const [stationSearch, setStationSearch] = useState('');
  const [passengerSearch, setPassengerSearch] = useState('');

  // Train Add/Edit Modal
  const [showTrainModal, setShowTrainModal] = useState(false);
  const [editingTrain, setEditingTrain] = useState<Train | null>(null);
  const [trainForm, setTrainForm] = useState({
    number: '',
    name: '',
    type: 'Superfast Express' as TrainType,
    originCode: 'SBC',
    destinationCode: 'MAS',
    departureTime: '14:30',
    arrivalTime: '20:15',
    durationMinutes: 345,
    distanceKm: 362,
    daysOfOperation: 'Daily',
    status: 'On Schedule' as TrainStatus,
    active: true,
    fare: 420,
  });

  // Station Add/Edit Modal
  const [showStationModal, setShowStationModal] = useState(false);
  const [editingStation, setEditingStation] = useState<Station | null>(null);
  const [stationForm, setStationForm] = useState({
    code: '',
    name: '',
    city: '',
    state: 'Karnataka',
    region: 'South Western Railway',
    platforms: 6,
    dailyDepartures: 24,
    status: 'Operational' as 'Operational' | 'Upgrading',
  });

  const flashSuccess = (msg: string) => {
    setErrorMsg('');
    setSuccessMsg(msg);
  };

  const flashError = (msg: string) => {
    setSuccessMsg('');
    setErrorMsg(msg);
  };

  const loadAllAdminData = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    setLoading(true);
    setErrorMsg('');
    const [ovRes, trRes, stRes, scRes, pxRes, bkRes, cnRes, auRes] = await Promise.all([
      adminApiService.fetchOverview(user),
      adminApiService.fetchTrains(user),
      adminApiService.fetchStations(user),
      adminApiService.fetchSchedules(user),
      adminApiService.fetchPassengers(user),
      adminApiService.fetchBookings(user),
      adminApiService.fetchCancellations(user),
      adminApiService.fetchAuditLogs(user),
    ]);
    setLoading(false);

    if (
      ovRes.status === 403 ||
      trRes.status === 403 ||
      ovRes.errorCode === 'ADMIN_REQUIRED'
    ) {
      setAccessDenied(true);
      return;
    }
    setAccessDenied(false);

    if (ovRes.ok && ovRes.overview) setOverview(ovRes.overview);
    if (trRes.ok && trRes.trains) setTrains(trRes.trains);
    if (stRes.ok && stRes.stations) setStations(stRes.stations);
    if (scRes.ok && scRes.schedules) setSchedules(scRes.schedules);
    if (pxRes.ok && pxRes.passengers) setPassengers(pxRes.passengers);
    if (bkRes.ok && bkRes.bookings) setBookings(bkRes.bookings);
    if (cnRes.ok && cnRes.cancellations) setCancellations(cnRes.cancellations);
    if (auRes.ok && auRes.logs) setAuditLogs(auRes.logs);

    if (!ovRes.ok) {
      flashError(ovRes.error || 'Could not load operations data from the database.');
    }
  }, [user]);

  useEffect(() => {
    void loadAllAdminData();
  }, [loadAllAdminData]);

  // --- Filtered lists ---
  const filteredTrains = useMemo(() => {
    const q = trainSearch.trim().toLowerCase();
    return trains.filter((t) => {
      if (trainTypeFilter !== 'All' && t.type !== trainTypeFilter) return false;
      if (trainStatusFilter !== 'All' && t.status !== trainStatusFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.number.toLowerCase().includes(q) ||
        t.originCode.toLowerCase().includes(q) ||
        t.destinationCode.toLowerCase().includes(q)
      );
    });
  }, [trains, trainSearch, trainTypeFilter, trainStatusFilter]);

  const filteredStations = useMemo(() => {
    const q = stationSearch.trim().toLowerCase();
    if (!q) return stations;
    return stations.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        (s.state || '').toLowerCase().includes(q) ||
        s.region.toLowerCase().includes(q)
    );
  }, [stations, stationSearch]);

  const filteredPassengers = useMemo(() => {
    const q = passengerSearch.trim().toLowerCase();
    if (!q) return passengers;
    return passengers.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
    );
  }, [passengers, passengerSearch]);

  // --- RBAC UI Gates (always backed by server 401/403 checks) ---
  if (!user) {
    return (
      <div className="min-h-screen bg-[#F4F0E6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
          <div className="bg-[#17365D] border-b-[3px] border-[#E5B52B] px-6 py-4 text-white flex items-center gap-3">
            <Lock className="h-5 w-5 text-[#E5B52B]" />
            <h1 className="font-board text-xl font-bold uppercase tracking-[0.04em]">
              Administrator Sign-In Required
            </h1>
          </div>
          <div className="p-6 space-y-4 text-sm text-[#4F5863]">
            <p>
              The SmartRail 2.0 Control Room (<span className="font-mono text-[#17365D]">/admin</span>) is restricted to authorized operations administrators.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => (onRequireAuth ? onRequireAuth() : onNavigate('auth'))}
                className="px-5 py-2.5 rounded-[2px] bg-[#17365D] hover:bg-[#102642] text-white font-board text-sm font-bold uppercase tracking-[0.06em] cursor-pointer"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="px-4 py-2.5 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] hover:bg-[#EAE4D6] text-[#252A30] text-sm font-semibold cursor-pointer"
              >
                Back to Home
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (user.role !== 'admin' || accessDenied) {
    return (
      <div className="min-h-screen bg-[#F4F0E6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-[2px] border-2 border-[#9E2A2B] overflow-hidden">
          <div className="bg-[#9E2A2B] border-b-[3px] border-[#E5B52B] px-6 py-4 text-white flex items-center gap-3">
            <ShieldAlert className="h-5 w-5 text-[#E5B52B]" />
            <h1 className="font-board text-xl font-bold uppercase tracking-[0.04em]">
              Access Denied · 403
            </h1>
          </div>
          <div className="p-6 space-y-4 text-sm text-[#4F5863]">
            <p>
              Your signed-in account (<strong className="text-[#17365D]">{user.email}</strong>) has passenger privileges only. Administrator credentials are required to view or manage railway operations.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onSwitchToPassenger}
                className="px-5 py-2.5 rounded-[2px] bg-[#17365D] hover:bg-[#102642] text-white font-board text-sm font-bold uppercase tracking-[0.06em] cursor-pointer"
              >
                Go to Passenger Dashboard
              </button>
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="px-4 py-2.5 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] hover:bg-[#EAE4D6] text-[#252A30] text-sm font-semibold cursor-pointer"
              >
                Homepage
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- Action Handlers ---
  const openAddTrainModal = () => {
    setEditingTrain(null);
    setTrainForm({
      number: `${12700 + Math.floor(Math.random() * 200)}`,
      name: '',
      type: 'Superfast Express',
      originCode: stations[0]?.code || 'SBC',
      destinationCode: stations[1]?.code || 'MAS',
      departureTime: '14:30',
      arrivalTime: '20:15',
      durationMinutes: 345,
      distanceKm: 362,
      daysOfOperation: 'Daily',
      status: 'On Schedule',
      active: true,
      fare: 420,
    });
    setShowTrainModal(true);
  };

  const openEditTrainModal = (train: Train) => {
    setEditingTrain(train);
    setTrainForm({
      number: train.number,
      name: train.name,
      type: train.type,
      originCode: train.originCode,
      destinationCode: train.destinationCode,
      departureTime: train.departureTime,
      arrivalTime: train.arrivalTime,
      durationMinutes: train.durationMinutes,
      distanceKm: train.distanceKm,
      daysOfOperation: train.daysOfOperation,
      status: train.status,
      active: train.active !== false,
      fare: Math.min(...train.classes.map((c) => c.fare)),
    });
    setShowTrainModal(true);
  };

  const handleSubmitTrain = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      ...(!editingTrain ? { number: trainForm.number.trim().toUpperCase() } : {}),
      name: trainForm.name.trim(),
      type: trainForm.type,
      originCode: trainForm.originCode,
      destinationCode: trainForm.destinationCode,
      departureTime: trainForm.departureTime,
      arrivalTime: trainForm.arrivalTime,
      durationMinutes: Number(trainForm.durationMinutes),
      distanceKm: Number(trainForm.distanceKm),
      daysOfOperation: trainForm.daysOfOperation.trim() || 'Daily',
      status: trainForm.status,
      active: trainForm.active,
      fare: Number(trainForm.fare),
    };
    const res = editingTrain
      ? await adminApiService.updateTrain(user, editingTrain.id, payload)
      : await adminApiService.createTrain(user, payload);
    setSaving(false);

    if (!res.ok) {
      flashError(res.error || 'Failed to save train.');
      return;
    }
    setShowTrainModal(false);
    flashSuccess(
      editingTrain
        ? `Updated train ${editingTrain.number} (${payload.name}).`
        : `Created train ${res.train?.number} (${res.train?.name}).`
    );
    await loadAllAdminData();
    onDataMutated?.();
  };

  const handleDeleteTrain = async (train: Train) => {
    setSaving(true);
    const res = await adminApiService.deleteTrain(user, train.id);
    setSaving(false);
    if (!res.ok) {
      flashError(res.error || `Could not delete train ${train.number}.`);
      return;
    }
    flashSuccess(`Deleted train ${train.number} (${train.name}).`);
    await loadAllAdminData();
    onDataMutated?.();
  };

  const handleQuickTrainStatus = async (train: Train, nextStatus: TrainStatus) => {
    setSaving(true);
    const res = await adminApiService.updateTrain(user, train.id, {
      name: train.name,
      type: train.type,
      originCode: train.originCode,
      destinationCode: train.destinationCode,
      departureTime: train.departureTime,
      arrivalTime: train.arrivalTime,
      durationMinutes: train.durationMinutes,
      distanceKm: train.distanceKm,
      daysOfOperation: train.daysOfOperation,
      status: nextStatus,
      active: train.active !== false,
    });
    setSaving(false);
    if (!res.ok) {
      flashError(res.error || 'Could not update train status.');
      return;
    }
    flashSuccess(`Train ${train.number} status set to ${nextStatus}.`);
    await loadAllAdminData();
    onDataMutated?.();
  };

  const openAddStationModal = () => {
    setEditingStation(null);
    setStationForm({
      code: '',
      name: '',
      city: '',
      state: '',
      region: 'South Western Railway',
      platforms: 6,
      dailyDepartures: 24,
      status: 'Operational',
    });
    setShowStationModal(true);
  };

  const openEditStationModal = (station: Station) => {
    setEditingStation(station);
    setStationForm({
      code: station.code,
      name: station.name,
      city: station.city,
      state: station.state || '',
      region: station.region,
      platforms: station.platforms,
      dailyDepartures: station.dailyDepartures,
      status: station.status,
    });
    setShowStationModal(true);
  };

  const handleSubmitStation = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      ...(!editingStation ? { code: stationForm.code.trim().toUpperCase() } : {}),
      name: stationForm.name.trim(),
      city: stationForm.city.trim(),
      state: stationForm.state.trim() || undefined,
      region: stationForm.region.trim() || 'Indian Railways',
      platforms: Number(stationForm.platforms),
      dailyDepartures: Number(stationForm.dailyDepartures),
      status: stationForm.status,
    };
    const res = editingStation
      ? await adminApiService.updateStation(user, editingStation.id, payload)
      : await adminApiService.createStation(user, payload);
    setSaving(false);

    if (!res.ok) {
      flashError(res.error || 'Failed to save station.');
      return;
    }
    setShowStationModal(false);
    flashSuccess(
      editingStation
        ? `Updated station ${editingStation.code} (${payload.name}).`
        : `Added station ${res.station?.code} (${res.station?.name}).`
    );
    await loadAllAdminData();
    onDataMutated?.();
  };

  const handleDeleteStation = async (station: Station) => {
    setSaving(true);
    const res = await adminApiService.deleteStation(user, station.id);
    setSaving(false);
    if (!res.ok) {
      flashError(res.error || `Cannot remove station ${station.code}.`);
      return;
    }
    flashSuccess(`Removed station ${station.code} (${station.name}).`);
    await loadAllAdminData();
    onDataMutated?.();
  };

  const handleSaveSchedule = async (
    trainNumber: string,
    payload: { operatingDays: string; stops: ManagedRouteStop[] }
  ) => {
    setSaving(true);
    const res = await adminApiService.updateSchedule(user, trainNumber, payload);
    setSaving(false);
    if (!res.ok) {
      flashError(res.error || 'Could not update train schedule.');
      return;
    }
    flashSuccess(`Schedule saved for train ${trainNumber}. Passenger search updated.`);
    await loadAllAdminData();
    onDataMutated?.();
  };

  const handleSaveCoaches = async (trainId: string, classes: TrainClassOption[]) => {
    setSaving(true);
    const res = await adminApiService.updateCoachInventory(user, trainId, classes);
    setSaving(false);
    if (!res.ok) {
      flashError(res.error || 'Could not update coach inventory.');
      return;
    }
    flashSuccess(`Coach & seat inventory updated for train ${res.train?.number || ''}.`);
    await loadAllAdminData();
    onDataMutated?.();
  };

  const handleUpdateBookingStatus = async (bookingId: string, status: BookingStatus) => {
    setSaving(true);
    const res = await adminApiService.updateBookingStatus(user, bookingId, status);
    setSaving(false);
    if (!res.ok) {
      flashError(res.error || 'Could not update booking status.');
      return;
    }
    flashSuccess(`Updated booking PNR ${res.booking?.pnr || ''} to ${status}.`);
    await loadAllAdminData();
  };

  const navItems: { id: AdminSection; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'trains', label: 'Trains', icon: TrainFront },
    { id: 'stations', label: 'Stations', icon: Building2 },
    { id: 'schedules', label: 'Routes & Schedules', icon: CalendarClock },
    { id: 'coaches', label: 'Coaches & Seats', icon: Armchair },
    { id: 'passengers', label: 'Passengers', icon: Users },
    { id: 'bookings', label: 'Bookings', icon: TicketCheck },
    { id: 'audit', label: 'Audit Log', icon: ClipboardList },
  ];

  const handleSelectNav = (id: AdminSection) => {
    onChangeSection(id);
    setMobileMenuOpen(false);
    setErrorMsg('');
    setSuccessMsg('');
  };

  return (
    <div className="min-h-screen bg-[#F4F0E6] text-[#252A30] flex flex-col lg:flex-row">
      {/* Deep Railway Blue Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-[#17365D] text-white justify-between border-r-[3px] border-[#E5B52B]">
        <div>
          <div className="h-16 px-6 flex items-center bg-[#102642] border-b border-white/15">
            <button type="button" onClick={() => onNavigate('home')} className="cursor-pointer">
              <BrandMark variant="light" />
            </button>
          </div>
          <div className="px-4 py-6">
            <p className="px-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#E5B52B] mb-2">
              Control Room
            </p>
            <nav className="space-y-1" aria-label="Admin dashboard navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-[2px] text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#E5B52B] text-[#17365D]'
                        : 'text-[#EAE4D6] hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="whitespace-nowrap">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="mt-8 pt-6 border-t border-white/15 space-y-1">
              <button
                type="button"
                onClick={onSwitchToPassenger}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-[2px] text-sm font-medium text-[#EAE4D6] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span>Passenger View</span>
              </button>
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-white/15 bg-[#102642]">
          <div className="px-2 mb-3">
            <p className="text-sm font-bold text-white truncate">{user.fullName}</p>
            <p className="text-xs text-[#E5B52B] font-mono uppercase tracking-wider truncate">
              Administrator
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-[2px] text-sm font-medium text-[#EAE4D6] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b-2 border-[#17365D] px-5 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden p-2 rounded-[2px] text-[#17365D] hover:bg-[#EAE4D6] cursor-pointer"
              aria-label="Toggle admin navigation"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <div className="text-sm text-[#4F5863] truncate">
              <span className="font-mono text-xs uppercase tracking-wider">Control Room</span>
              <span className="mx-2" aria-hidden="true">/</span>
              <span className="font-board text-lg font-bold uppercase tracking-[0.04em] text-[#17365D]">
                {navItems.find((n) => n.id === activeSection)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadAllAdminData()}
              className="h-9 px-3 inline-flex items-center gap-1.5 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] hover:bg-[#EAE4D6] text-xs font-semibold text-[#17365D] cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={openAddTrainModal}
              className="h-9 inline-flex items-center gap-1.5 px-4 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] text-white font-board text-xs sm:text-sm font-bold uppercase tracking-[0.06em] whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add Train</span>
            </button>
          </div>
        </header>

        {mobileMenuOpen && (
          <div className="lg:hidden bg-[#17365D] text-white px-5 py-4 space-y-1 border-b-[3px] border-[#E5B52B]">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`w-full text-left px-3 py-2.5 rounded-[2px] text-sm font-semibold ${
                  activeSection === item.id
                    ? 'bg-[#E5B52B] text-[#17365D]'
                    : 'text-[#EAE4D6] hover:bg-white/10'
                }`}
              >
                {item.label}
              </button>
            ))}
            <div className="pt-3 mt-2 border-t border-white/15 flex items-center justify-between text-sm">
              <button type="button" onClick={onSwitchToPassenger} className="text-[#E5B52B] font-semibold">
                Passenger View
              </button>
              <button type="button" onClick={onSignOut} className="text-[#EAE4D6]">
                Sign Out
              </button>
            </div>
          </div>
        )}

        <main className="p-5 sm:p-8 max-w-[1260px] w-full mx-auto space-y-6">
          {/* Feedback Banners */}
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 px-4 py-3 rounded-[2px] bg-[#FDF1F0] border border-[#9E2A2B] border-l-4 text-sm text-[#9E2A2B]"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span className="font-medium">{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg('')}
                className="p-0.5 hover:bg-[#9E2A2B]/10 rounded-[2px] cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="flex items-start justify-between gap-3 px-4 py-3 rounded-[2px] bg-[#E6F2EB] border border-[#26734D] border-l-4 text-sm text-[#1C573A]"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span className="font-medium">{successMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setSuccessMsg('')}
                className="p-0.5 hover:bg-[#26734D]/10 rounded-[2px] cursor-pointer"
                aria-label="Dismiss notice"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Initial Loading State */}
          {loading && !overview && (
            <div className="bg-white rounded-[2px] border border-[#BFB59E] p-10 text-center text-sm text-[#4F5863]">
              Loading live railway operations data from database...
            </div>
          )}

          {/* 1. OVERVIEW */}
          {activeSection === 'overview' && overview && (
            <div className="space-y-7">
              <div className="border-b border-[#CFC6B4] pb-4">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[#8C6300] font-semibold">
                  SmartRail Network Operations · Live Database Metrics
                </p>
                <h1 className="font-board text-3xl sm:text-4xl font-bold uppercase tracking-[0.02em] text-[#17365D] mt-0.5">
                  Operations Overview
                </h1>
              </div>

              {/* 6 Core Database KPIs + Active Revenue */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                <StatCard label="Registered Passengers" value={overview.totalPassengers} accent="#17365D" sub="Database user accounts" />
                <StatCard label="Total Trains" value={overview.totalTrains} accent="#17365D" sub={`${overview.activeTrains} active in service`} />
                <StatCard label="Total Stations" value={overview.totalStations} accent="#E5B52B" sub="Registered terminals" />
                <StatCard label="Total Bookings" value={overview.totalBookings} accent="#17365D" sub={`${overview.waitlistedBookings} RAC / waitlisted`} />
                <StatCard label="Confirmed Bookings" value={overview.confirmedBookings} accent="#26734D" sub={`${overview.completedBookings} completed`} />
                <StatCard label="Cancelled Bookings" value={overview.cancelledBookings} accent="#9E2A2B" sub="Recorded cancellations" />
                <div className="bg-white rounded-[2px] border border-[#BFB59E] border-t-4 border-t-[#26734D] p-5 sm:col-span-2">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-[#4F5863]">
                    Active Revenue (Simulated)
                  </p>
                  <p className="font-board text-4xl font-bold text-[#17365D] tabular-nums mt-1.5">
                    {formatCurrency(overview.activeRevenue)}
                  </p>
                  <p className="text-xs text-[#4F5863] mt-1">
                    Calculated from all non-cancelled bookings in the database.
                  </p>
                </div>
              </div>

              {/* Breakdown Bars */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <BreakdownCard title="Train Status" items={overview.trainStatusBreakdown} total={Math.max(1, overview.totalTrains)} barColor="bg-[#17365D]" />
                <BreakdownCard title="Train Types" items={overview.trainTypeBreakdown} total={Math.max(1, overview.totalTrains)} barColor="bg-[#E5B52B]" />
                <BreakdownCard title="Booking Status" items={overview.bookingStatusBreakdown} total={Math.max(1, overview.totalBookings)} barColor="bg-[#26734D]" />
              </div>

              {/* Recent Booking Activity */}
              <section className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#CFC6B4] bg-[#F9F7F2] flex items-center justify-between gap-4">
                  <h2 className="font-board text-lg font-bold uppercase tracking-[0.04em] text-[#17365D]">
                    Recent Booking Activity
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleSelectNav('bookings')}
                    className="font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] hover:text-[#26734D] underline underline-offset-2 cursor-pointer"
                  >
                    Manage all bookings →
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#252A30] border-b-2 border-[#E5B52B] font-board text-xs font-bold uppercase tracking-[0.06em] text-[#E5B52B]">
                        <th className="py-3 px-4">PNR</th>
                        <th className="py-3 px-4">Passenger</th>
                        <th className="py-3 px-4">Train / Route</th>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4 text-right">Fare</th>
                        <th className="py-3 px-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE4D6] text-sm">
                      {overview.recentBookings.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-[#4F5863]">
                            No bookings recorded yet.
                          </td>
                        </tr>
                      ) : (
                        overview.recentBookings.map((b) => (
                          <tr key={b.id} className="hover:bg-[#F9F7F2]">
                            <td className="py-3 px-4 font-mono text-xs font-bold text-[#17365D] whitespace-nowrap">
                              {b.pnr}
                            </td>
                            <td className="py-3 px-4 font-semibold text-[#252A30] whitespace-nowrap">
                              {b.passengerName}
                            </td>
                            <td className="py-3 px-4 text-xs text-[#4F5863] whitespace-nowrap">
                              {b.trainNumber} · {b.originCode} → {b.destinationCode}
                            </td>
                            <td className="py-3 px-4 text-xs font-mono text-[#252A30] tabular-nums whitespace-nowrap">
                              {formatDateDMY(b.journeyDate)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs font-bold text-[#17365D] tabular-nums whitespace-nowrap">
                              {formatCurrency(b.totalFare)}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <StatusLabel status={b.status} />
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Recent Audit Snippet */}
              <section className="bg-white rounded-[2px] border border-[#BFB59E] overflow-hidden">
                <div className="px-5 py-3 bg-[#F9F7F2] border-b border-[#CFC6B4] flex items-center justify-between">
                  <h2 className="font-board text-base font-bold uppercase tracking-[0.04em] text-[#17365D]">
                    Recent Admin Audit Actions
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleSelectNav('audit')}
                    className="font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] underline underline-offset-2 cursor-pointer"
                  >
                    Full audit log →
                  </button>
                </div>
                {overview.recentAuditLogs.length === 0 ? (
                  <p className="px-5 py-5 text-xs text-[#4F5863]">
                    No administrator mutations recorded yet in this session.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#EAE4D6] text-xs">
                    {overview.recentAuditLogs.slice(0, 5).map((log) => (
                      <li key={log.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="px-1.5 py-0.5 mr-2 rounded-[2px] bg-[#17365D] text-[#E5B52B] font-mono text-[10px] font-bold">
                            {log.action}
                          </span>
                          <span className="text-[#252A30]">{log.summary}</span>
                        </div>
                        <span className="font-mono text-[#4F5863] whitespace-nowrap">
                          {new Date(log.timestamp).toLocaleString('en-IN')}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          {/* 2. TRAINS MANAGEMENT */}
          {activeSection === 'trains' && (
            <section className="space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div>
                  <h1 className="font-board text-3xl font-bold uppercase tracking-[0.02em] text-[#17365D]">
                    Train Management
                  </h1>
                  <p className="text-sm text-[#4F5863] mt-1">
                    Add, edit, activate/deactivate, or safely delete services after booking dependency verification.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search className="h-4 w-4 text-[#4F5863] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={trainSearch}
                      onChange={(e) => setTrainSearch(e.target.value)}
                      placeholder="Number, name, station"
                      className="h-9 pl-9 pr-3 rounded-[2px] border border-[#BFB59E] bg-white text-xs text-[#252A30]"
                    />
                  </div>
                  <select
                    aria-label="Filter by train type"
                    value={trainTypeFilter}
                    onChange={(e) => setTrainTypeFilter(e.target.value as TrainType | 'All')}
                    className="h-9 px-2.5 rounded-[2px] border border-[#BFB59E] bg-white text-xs font-semibold text-[#17365D]"
                  >
                    <option value="All">All Types</option>
                    <option value="Vande Bharat">Vande Bharat</option>
                    <option value="Rajdhani / Shatabdi">Rajdhani / Shatabdi</option>
                    <option value="Superfast Express">Superfast Express</option>
                    <option value="Mail / Express">Mail / Express</option>
                  </select>
                  <select
                    aria-label="Filter by train status"
                    value={trainStatusFilter}
                    onChange={(e) => setTrainStatusFilter(e.target.value as TrainStatus | 'All')}
                    className="h-9 px-2.5 rounded-[2px] border border-[#BFB59E] bg-white text-xs font-semibold text-[#17365D]"
                  >
                    <option value="All">All Statuses</option>
                    <option value="On Schedule">On Schedule</option>
                    <option value="Delayed">Delayed</option>
                    <option value="Maintenance">Maintenance</option>
                  </select>
                </div>
              </div>

              <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#252A30] border-b-2 border-[#E5B52B] font-board text-xs font-bold uppercase tracking-[0.06em] text-[#E5B52B]">
                        <th className="py-3 px-4">Number</th>
                        <th className="py-3 px-4">Train Name / Days</th>
                        <th className="py-3 px-4">Corridor</th>
                        <th className="py-3 px-4">Classes</th>
                        <th className="py-3 px-4">Active</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE4D6] text-sm">
                      {filteredTrains.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-[#4F5863]">
                            No trains matched your search filters.
                          </td>
                        </tr>
                      ) : (
                        filteredTrains.map((t) => (
                          <tr key={t.id} className="hover:bg-[#F9F7F2]">
                            <td className="py-3 px-4 font-mono text-xs font-bold text-[#17365D] whitespace-nowrap">
                              {t.number}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <p className="font-semibold text-[#17365D]">{t.name}</p>
                              <p className="text-xs text-[#4F5863]">
                                {t.type} · {t.daysOfOperation}
                              </p>
                            </td>
                            <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                              <span className="px-1.5 py-0.5 bg-[#FCF4D9] border border-[#E5B52B] rounded-[2px] font-bold">
                                {t.originCode}
                              </span>{' '}
                              →{' '}
                              <span className="px-1.5 py-0.5 bg-[#E6F2EB] border border-[#26734D] text-[#1C573A] rounded-[2px] font-bold">
                                {t.destinationCode}
                              </span>
                            </td>
                            <td className="py-3 px-4 font-mono text-[11px] text-[#252A30] whitespace-nowrap">
                              {t.classes.map((c) => c.classType).join(', ')}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-[2px] font-mono text-[10px] font-bold uppercase ${
                                  t.active !== false
                                    ? 'bg-[#E6F2EB] text-[#1C573A] border border-[#26734D]'
                                    : 'bg-[#FDF1F0] text-[#9E2A2B] border border-[#E6B8B3]'
                                }`}
                              >
                                {t.active !== false ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <select
                                aria-label={`Status for ${t.number}`}
                                value={t.status}
                                onChange={(e) =>
                                  void handleQuickTrainStatus(t, e.target.value as TrainStatus)
                                }
                                className="h-8 px-2 rounded-[2px] border border-[#BFB59E] text-xs font-semibold text-[#17365D] bg-white"
                              >
                                <option value="On Schedule">On Schedule</option>
                                <option value="Delayed">Delayed</option>
                                <option value="Maintenance">Maintenance</option>
                              </select>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditTrainModal(t)}
                                  className="p-1.5 rounded-[2px] border border-[#17365D] bg-white hover:bg-[#EAE4D6] text-[#17365D] cursor-pointer"
                                  aria-label={`Edit train ${t.number}`}
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleDeleteTrain(t)}
                                  className="p-1.5 rounded-[2px] border border-[#E6B8B3] bg-white hover:bg-[#FDF1F0] text-[#9E2A2B] cursor-pointer"
                                  aria-label={`Delete train ${t.number}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* 3. STATIONS MANAGEMENT */}
          {activeSection === 'stations' && (
            <section className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-board text-3xl font-bold uppercase tracking-[0.02em] text-[#17365D]">
                    Station Management
                  </h1>
                  <p className="text-sm text-[#4F5863] mt-1">
                    Add, update, or safely remove railway stations when unreferenced by trains and bookings.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <Search className="h-4 w-4 text-[#4F5863] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={stationSearch}
                      onChange={(e) => setStationSearch(e.target.value)}
                      placeholder="Name, code, or state"
                      className="h-9 pl-9 pr-3 rounded-[2px] border border-[#BFB59E] bg-white text-xs text-[#252A30]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={openAddStationModal}
                    className="h-9 inline-flex items-center gap-1.5 px-4 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] text-white font-board text-xs font-bold uppercase tracking-[0.06em] whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Station
                  </button>
                </div>
              </div>

              <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#252A30] border-b-2 border-[#E5B52B] font-board text-xs font-bold uppercase tracking-[0.06em] text-[#E5B52B]">
                        <th className="py-3 px-4">Code</th>
                        <th className="py-3 px-4">Station Name</th>
                        <th className="py-3 px-4">City / State / Zone</th>
                        <th className="py-3 px-4 text-right">Platforms</th>
                        <th className="py-3 px-4 text-right">Daily Trains</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE4D6] text-sm">
                      {filteredStations.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-[#4F5863]">
                            No stations matched your search query.
                          </td>
                        </tr>
                      ) : (
                        filteredStations.map((s) => (
                          <tr key={s.id} className="hover:bg-[#F9F7F2]">
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="station-sign px-2 py-0.5 text-[11px]">{s.code}</span>
                            </td>
                            <td className="py-3 px-4 font-semibold text-[#17365D] whitespace-nowrap">
                              {s.name}
                            </td>
                            <td className="py-3 px-4 text-xs text-[#4F5863] whitespace-nowrap">
                              {s.city}
                              {s.state ? `, ${s.state}` : ''} · {s.region}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                              {s.platforms}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                              {s.dailyDepartures}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <StatusLabel status={s.status} />
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditStationModal(s)}
                                  className="p-1.5 rounded-[2px] border border-[#17365D] bg-white hover:bg-[#EAE4D6] text-[#17365D] cursor-pointer"
                                  aria-label={`Edit station ${s.code}`}
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleDeleteStation(s)}
                                  className="p-1.5 rounded-[2px] border border-[#E6B8B3] bg-white hover:bg-[#FDF1F0] text-[#9E2A2B] cursor-pointer"
                                  aria-label={`Remove station ${s.code}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* 4. ROUTES & SCHEDULES */}
          {activeSection === 'schedules' && (
            <RouteScheduleEditor
              trains={trains}
              stations={stations}
              schedules={schedules}
              saving={saving}
              onSaveSchedule={handleSaveSchedule}
            />
          )}

          {/* 5. COACHES & SEATS */}
          {activeSection === 'coaches' && (
            <CoachInventoryManager
              trains={trains}
              saving={saving}
              onSaveCoaches={handleSaveCoaches}
            />
          )}

          {/* 6. PASSENGERS DIRECTORY */}
          {activeSection === 'passengers' && (
            <section className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-board text-3xl font-bold uppercase tracking-[0.02em] text-[#17365D]">
                    Registered Passengers
                  </h1>
                  <p className="text-sm text-[#4F5863] mt-1">
                    Directory of registered passenger accounts and booking counts. Credentials and sensitive auth data are never exposed.
                  </p>
                </div>
                <div className="relative">
                  <Search className="h-4 w-4 text-[#4F5863] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={passengerSearch}
                    onChange={(e) => setPassengerSearch(e.target.value)}
                    placeholder="Search name or email"
                    className="h-9 pl-9 pr-3 rounded-[2px] border border-[#BFB59E] bg-white text-xs text-[#252A30]"
                  />
                </div>
              </div>

              <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#252A30] border-b-2 border-[#E5B52B] font-board text-xs font-bold uppercase tracking-[0.06em] text-[#E5B52B]">
                        <th className="py-3 px-4">Name</th>
                        <th className="py-3 px-4">Email</th>
                        <th className="py-3 px-4">Role</th>
                        <th className="py-3 px-4">Pref. Class</th>
                        <th className="py-3 px-4">Member Since</th>
                        <th className="py-3 px-4 text-right">Bookings (Active)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE4D6] text-sm">
                      {filteredPassengers.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-[#4F5863]">
                            No accounts matched your search.
                          </td>
                        </tr>
                      ) : (
                        filteredPassengers.map((p) => (
                          <tr key={p.id} className="hover:bg-[#F9F7F2]">
                            <td className="py-3 px-4 font-semibold text-[#17365D] whitespace-nowrap">
                              {p.fullName}
                            </td>
                            <td className="py-3 px-4 text-xs text-[#4F5863] whitespace-nowrap">
                              {p.email}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-[2px] font-mono text-[10px] font-bold uppercase ${
                                  p.role === 'admin'
                                    ? 'bg-[#17365D] text-[#E5B52B]'
                                    : 'bg-[#EAE4D6] text-[#252A30]'
                                }`}
                              >
                                {p.role}
                              </span>
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-[#252A30]">
                              {p.preferredClass || '—'}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-[#4F5863] whitespace-nowrap">
                              {formatDateDMY(p.memberSince)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs font-bold text-[#17365D] tabular-nums">
                              {p.bookingsCount} ({p.activeBookingsCount})
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* 7. BOOKINGS & CANCELLATIONS */}
          {activeSection === 'bookings' && (
            <AdminBookingsPanel
              bookings={bookings}
              cancellations={cancellations}
              onUpdateBookingStatus={handleUpdateBookingStatus}
            />
          )}

          {/* 8. AUDIT LOG */}
          {activeSection === 'audit' && (
            <section className="space-y-5">
              <div>
                <h1 className="font-board text-3xl font-bold uppercase tracking-[0.02em] text-[#17365D]">
                  Admin Audit Log
                </h1>
                <p className="text-sm text-[#4F5863] mt-1">
                  Persisted chronological history of administrative changes across trains, stations, schedules, coaches, and bookings.
                </p>
              </div>

              <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#252A30] border-b-2 border-[#E5B52B] font-board text-xs font-bold uppercase tracking-[0.06em] text-[#E5B52B]">
                        <th className="py-3 px-4">Timestamp</th>
                        <th className="py-3 px-4">Administrator</th>
                        <th className="py-3 px-4">Action</th>
                        <th className="py-3 px-4">Entity</th>
                        <th className="py-3 px-4">Summary</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE4D6] text-xs">
                      {auditLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-sm text-[#4F5863]">
                            No administrative actions logged yet. Changes made in the Control Room will appear here automatically.
                          </td>
                        </tr>
                      ) : (
                        auditLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-[#F9F7F2]">
                            <td className="py-3 px-4 font-mono text-[#4F5863] whitespace-nowrap">
                              {new Date(log.timestamp).toLocaleString('en-IN')}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <p className="font-semibold text-[#17365D]">{log.actorName}</p>
                              <p className="text-[11px] text-[#4F5863]">{log.actorEmail}</p>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded-[2px] bg-[#17365D] text-[#E5B52B] font-mono text-[10px] font-bold">
                                {log.action}
                              </span>
                            </td>
                            <td className="py-3 px-4 font-mono text-[#252A30] whitespace-nowrap">
                              {log.entityType}:{log.entityId}
                            </td>
                            <td className="py-3 px-4 text-[#252A30]">{log.summary}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Add / Edit Train Modal */}
      {showTrainModal && (
        <div
          className="fixed inset-0 z-50 bg-[#102642]/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitTrain}
            className="bg-white rounded-[2px] border-2 border-[#17365D] max-w-xl w-full overflow-hidden max-h-[90vh] overflow-y-auto"
          >
            <div className="bg-[#17365D] border-b-[3px] border-[#E5B52B] px-5 py-4 flex items-center justify-between text-white sticky top-0">
              <h2 className="font-board text-xl font-bold uppercase tracking-[0.04em]">
                {editingTrain ? `Edit Train ${editingTrain.number}` : 'Add New Train Service'}
              </h2>
              <button
                type="button"
                onClick={() => setShowTrainModal(false)}
                className="p-1.5 rounded-[2px] text-[#EAE4D6] hover:bg-white/10 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Train Number
                  </label>
                  <input
                    required
                    disabled={Boolean(editingTrain)}
                    value={trainForm.number}
                    onChange={(e) => setTrainForm({ ...trainForm, number: e.target.value })}
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] disabled:bg-[#EAE4D6] font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Train Type
                  </label>
                  <select
                    value={trainForm.type}
                    onChange={(e) =>
                      setTrainForm({ ...trainForm, type: e.target.value as TrainType })
                    }
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm"
                  >
                    <option value="Vande Bharat">Vande Bharat</option>
                    <option value="Rajdhani / Shatabdi">Rajdhani / Shatabdi</option>
                    <option value="Superfast Express">Superfast Express</option>
                    <option value="Mail / Express">Mail / Express</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Train Name
                  </label>
                  <input
                    required
                    placeholder="e.g. Brindavan Superfast Express"
                    value={trainForm.name}
                    onChange={(e) => setTrainForm({ ...trainForm, name: e.target.value })}
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm"
                  />
                </div>
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Source Station
                  </label>
                  <select
                    value={trainForm.originCode}
                    onChange={(e) => setTrainForm({ ...trainForm, originCode: e.target.value })}
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm"
                  >
                    {stations.map((s) => (
                      <option key={s.id} value={s.code}>
                        {s.city} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Destination Station
                  </label>
                  <select
                    value={trainForm.destinationCode}
                    onChange={(e) =>
                      setTrainForm({ ...trainForm, destinationCode: e.target.value })
                    }
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm"
                  >
                    {stations.map((s) => (
                      <option key={s.id} value={s.code}>
                        {s.city} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Departure (IST)
                  </label>
                  <input
                    type="time"
                    value={trainForm.departureTime}
                    onChange={(e) =>
                      setTrainForm({ ...trainForm, departureTime: e.target.value })
                    }
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Arrival (IST)
                  </label>
                  <input
                    type="time"
                    value={trainForm.arrivalTime}
                    onChange={(e) => setTrainForm({ ...trainForm, arrivalTime: e.target.value })}
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Duration (minutes)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={4000}
                    value={trainForm.durationMinutes}
                    onChange={(e) =>
                      setTrainForm({ ...trainForm, durationMinutes: Number(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Distance (km)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={5000}
                    value={trainForm.distanceKm}
                    onChange={(e) =>
                      setTrainForm({ ...trainForm, distanceKm: Number(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Operating Days
                  </label>
                  <input
                    value={trainForm.daysOfOperation}
                    onChange={(e) =>
                      setTrainForm({ ...trainForm, daysOfOperation: e.target.value })
                    }
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm"
                  />
                </div>
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Status
                  </label>
                  <select
                    value={trainForm.status}
                    onChange={(e) =>
                      setTrainForm({ ...trainForm, status: e.target.value as TrainStatus })
                    }
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm"
                  >
                    <option value="On Schedule">On Schedule</option>
                    <option value="Delayed">Delayed</option>
                    <option value="Maintenance">Maintenance</option>
                  </select>
                </div>
                {!editingTrain && (
                  <div>
                    <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                      Base SL Fare (₹)
                    </label>
                    <input
                      type="number"
                      min={50}
                      value={trainForm.fare}
                      onChange={(e) => setTrainForm({ ...trainForm, fare: Number(e.target.value) })}
                      className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm tabular-nums"
                    />
                  </div>
                )}
                <div className="flex items-center gap-2 pt-5">
                  <input
                    id="train-active-toggle"
                    type="checkbox"
                    checked={trainForm.active}
                    onChange={(e) => setTrainForm({ ...trainForm, active: e.target.checked })}
                    className="h-4 w-4 accent-[#26734D]"
                  />
                  <label htmlFor="train-active-toggle" className="text-sm font-semibold text-[#17365D]">
                    Active in passenger search
                  </label>
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-3 border-t border-[#EAE4D6]">
                <button
                  type="button"
                  onClick={() => setShowTrainModal(false)}
                  className="px-4 py-2 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] disabled:opacity-60 text-white font-board text-sm font-bold uppercase tracking-[0.06em] cursor-pointer"
                >
                  {saving ? 'Saving...' : editingTrain ? 'Update Train' : 'Create Train'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Station Modal */}
      {showStationModal && (
        <div
          className="fixed inset-0 z-50 bg-[#102642]/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitStation}
            className="bg-white rounded-[2px] border-2 border-[#17365D] max-w-md w-full overflow-hidden"
          >
            <div className="bg-[#17365D] border-b-[3px] border-[#E5B52B] px-5 py-4 flex items-center justify-between text-white">
              <h2 className="font-board text-xl font-bold uppercase tracking-[0.04em]">
                {editingStation ? `Edit Station ${editingStation.code}` : 'Add Railway Station'}
              </h2>
              <button
                type="button"
                onClick={() => setShowStationModal(false)}
                className="p-1.5 rounded-[2px] text-[#EAE4D6] hover:bg-white/10 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Station Code
                  </label>
                  <input
                    required
                    disabled={Boolean(editingStation)}
                    maxLength={5}
                    placeholder="e.g. CBE"
                    value={stationForm.code}
                    onChange={(e) =>
                      setStationForm({ ...stationForm, code: e.target.value.toUpperCase() })
                    }
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] disabled:bg-[#EAE4D6] font-mono text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Status
                  </label>
                  <select
                    value={stationForm.status}
                    onChange={(e) =>
                      setStationForm({
                        ...stationForm,
                        status: e.target.value as 'Operational' | 'Upgrading',
                      })
                    }
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm"
                  >
                    <option value="Operational">Operational</option>
                    <option value="Upgrading">Upgrading</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                  Station Name
                </label>
                <input
                  required
                  placeholder="e.g. Coimbatore Junction"
                  value={stationForm.name}
                  onChange={(e) => setStationForm({ ...stationForm, name: e.target.value })}
                  className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    City
                  </label>
                  <input
                    required
                    value={stationForm.city}
                    onChange={(e) => setStationForm({ ...stationForm, city: e.target.value })}
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm"
                  />
                </div>
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    State
                  </label>
                  <input
                    placeholder="e.g. Tamil Nadu"
                    value={stationForm.state}
                    onChange={(e) => setStationForm({ ...stationForm, state: e.target.value })}
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                  Railway Zone / Region
                </label>
                <input
                  value={stationForm.region}
                  onChange={(e) => setStationForm({ ...stationForm, region: e.target.value })}
                  className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Platforms
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={stationForm.platforms}
                    onChange={(e) =>
                      setStationForm({ ...stationForm, platforms: Number(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
                    Daily Departures
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={2000}
                    value={stationForm.dailyDepartures}
                    onChange={(e) =>
                      setStationForm({ ...stationForm, dailyDepartures: Number(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm tabular-nums"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-3 border-t border-[#EAE4D6]">
                <button
                  type="button"
                  onClick={() => setShowStationModal(false)}
                  className="px-4 py-2 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] disabled:opacity-60 text-white font-board text-sm font-bold uppercase tracking-[0.06em] cursor-pointer"
                >
                  {saving ? 'Saving...' : editingStation ? 'Update Station' : 'Add Station'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  accent,
  sub,
}: {
  label: string;
  value: number;
  accent: string;
  sub: string;
}) {
  return (
    <div
      className="bg-white rounded-[2px] border border-[#BFB59E] border-t-4 p-5"
      style={{ borderTopColor: accent }}
    >
      <p className="font-mono text-[11px] uppercase tracking-wider text-[#4F5863]">{label}</p>
      <p className="font-board text-4xl font-bold text-[#17365D] tabular-nums mt-1.5">
        {value.toLocaleString('en-IN')}
      </p>
      <p className="text-xs text-[#4F5863] mt-1">{sub}</p>
    </div>
  );
}

function BreakdownCard({
  title,
  items,
  total,
  barColor,
}: {
  title: string;
  items: { label: string; count: number }[];
  total: number;
  barColor: string;
}) {
  return (
    <div className="bg-white rounded-[2px] border border-[#BFB59E] p-5 space-y-3">
      <h2 className="font-board text-base font-bold uppercase tracking-[0.04em] text-[#17365D] border-b border-[#EAE4D6] pb-2">
        {title}
      </h2>
      <div className="space-y-2.5">
        {items.map((item) => {
          const pct = Math.round((item.count / total) * 100);
          return (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#252A30]">{item.label}</span>
                <span className="font-mono font-bold text-[#17365D] tabular-nums">
                  {item.count} ({pct}%)
                </span>
              </div>
              <div className="h-2 w-full bg-[#EAE4D6] rounded-[1px] overflow-hidden">
                <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
