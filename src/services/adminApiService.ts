import {
  AdminAuditLogEntry,
  AdminCancellationRecord,
  AdminOverviewData,
  AdminPassengerSummary,
  BookingStatus,
  ManagedRouteStop,
  ManagedTrainSchedule,
  PassengerBooking,
  Station,
  Train,
  TrainClassOption,
  TrainStatus,
  TrainType,
  UserProfile,
} from '../types/railway';
import { authService } from './authService';

async function getAdminHeaders(user: UserProfile | null): Promise<Record<string, string> | null> {
  if (!user) return null;
  const token = await authService.ensureServerToken(user);
  if (!token) return null;
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

interface ApiBaseResult {
  ok: boolean;
  status?: number;
  errorCode?: string;
  error?: string;
}

async function requestJson<T>(
  url: string,
  options: RequestInit,
  user: UserProfile | null
): Promise<ApiBaseResult & T> {
  const headers = await getAdminHeaders(user);
  if (!headers) {
    return {
      ok: false,
      status: 401,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in with an administrator account to continue.',
    } as ApiBaseResult & T;
  }

  try {
    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) {
      return {
        ...data,
        ok: false,
        status: res.status,
        errorCode: data?.errorCode,
        error: data?.error || `Request failed (${res.status}).`,
      } as ApiBaseResult & T;
    }
    return { ...data, ok: true, status: res.status } as ApiBaseResult & T;
  } catch {
    return {
      ok: false,
      error: 'Network error while communicating with the SmartRail server.',
    } as ApiBaseResult & T;
  }
}

export interface TrainPayloadInput {
  number?: string;
  name: string;
  type: TrainType;
  originCode: string;
  destinationCode: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  distanceKm: number;
  daysOfOperation: string;
  status: TrainStatus;
  active: boolean;
  fare?: number;
}

export interface StationPayloadInput {
  code?: string;
  name: string;
  city: string;
  state?: string;
  region: string;
  platforms: number;
  dailyDepartures: number;
  status: 'Operational' | 'Upgrading';
}

export const adminApiService = {
  fetchOverview(user: UserProfile | null) {
    return requestJson<{ overview?: AdminOverviewData }>(
      '/api/admin/overview',
      { method: 'GET' },
      user
    );
  },

  fetchTrains(user: UserProfile | null) {
    return requestJson<{ trains?: Train[] }>('/api/admin/trains', { method: 'GET' }, user);
  },

  createTrain(user: UserProfile | null, payload: TrainPayloadInput) {
    return requestJson<{ train?: Train }>(
      '/api/admin/trains',
      { method: 'POST', body: JSON.stringify(payload) },
      user
    );
  },

  updateTrain(user: UserProfile | null, trainId: string, payload: TrainPayloadInput) {
    return requestJson<{ train?: Train }>(
      `/api/admin/trains/${encodeURIComponent(trainId)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      user
    );
  },

  deleteTrain(user: UserProfile | null, trainId: string) {
    return requestJson<Record<string, never>>(
      `/api/admin/trains/${encodeURIComponent(trainId)}`,
      { method: 'DELETE' },
      user
    );
  },

  updateCoachInventory(user: UserProfile | null, trainId: string, classes: TrainClassOption[]) {
    return requestJson<{ train?: Train }>(
      `/api/admin/trains/${encodeURIComponent(trainId)}/coaches`,
      { method: 'PUT', body: JSON.stringify({ classes }) },
      user
    );
  },

  fetchStations(user: UserProfile | null) {
    return requestJson<{ stations?: Station[] }>('/api/admin/stations', { method: 'GET' }, user);
  },

  createStation(user: UserProfile | null, payload: StationPayloadInput) {
    return requestJson<{ station?: Station }>(
      '/api/admin/stations',
      { method: 'POST', body: JSON.stringify(payload) },
      user
    );
  },

  updateStation(user: UserProfile | null, stationId: string, payload: StationPayloadInput) {
    return requestJson<{ station?: Station }>(
      `/api/admin/stations/${encodeURIComponent(stationId)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      user
    );
  },

  deleteStation(user: UserProfile | null, stationId: string) {
    return requestJson<Record<string, never>>(
      `/api/admin/stations/${encodeURIComponent(stationId)}`,
      { method: 'DELETE' },
      user
    );
  },

  fetchSchedules(user: UserProfile | null) {
    return requestJson<{ schedules?: ManagedTrainSchedule[] }>(
      '/api/admin/schedules',
      { method: 'GET' },
      user
    );
  },

  updateSchedule(
    user: UserProfile | null,
    trainNumber: string,
    payload: { operatingDays: string; stops: ManagedRouteStop[] }
  ) {
    return requestJson<{ schedule?: ManagedTrainSchedule; train?: Train }>(
      `/api/admin/schedules/${encodeURIComponent(trainNumber)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      user
    );
  },

  fetchPassengers(user: UserProfile | null, search?: string) {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    return requestJson<{ passengers?: AdminPassengerSummary[] }>(
      `/api/admin/passengers${qs}`,
      { method: 'GET' },
      user
    );
  },

  fetchBookings(user: UserProfile | null, params?: { search?: string; status?: BookingStatus | 'All' }) {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.status && params.status !== 'All') query.set('status', params.status);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return requestJson<{ bookings?: PassengerBooking[] }>(
      `/api/admin/bookings${qs}`,
      { method: 'GET' },
      user
    );
  },

  updateBookingStatus(user: UserProfile | null, bookingId: string, status: BookingStatus) {
    return requestJson<{ booking?: PassengerBooking }>(
      `/api/admin/bookings/${encodeURIComponent(bookingId)}/status`,
      { method: 'PUT', body: JSON.stringify({ status }) },
      user
    );
  },

  fetchCancellations(user: UserProfile | null) {
    return requestJson<{ cancellations?: AdminCancellationRecord[] }>(
      '/api/admin/cancellations',
      { method: 'GET' },
      user
    );
  },

  fetchAuditLogs(user: UserProfile | null) {
    return requestJson<{ logs?: AdminAuditLogEntry[] }>(
      '/api/admin/audit-logs',
      { method: 'GET' },
      user
    );
  },
};
