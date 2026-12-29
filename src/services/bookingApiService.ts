import {
  AgentPassengerDetail,
  CancellationEstimate,
  PassengerBooking,
  TravelClass,
  UserProfile,
} from '../types/railway';
import { authService } from './authService';

export interface PnrLookupResponse {
  ok: boolean;
  errorCode?: string;
  error?: string;
  booking?: PassengerBooking;
  cancellationEstimate?: CancellationEstimate;
  liveTracking?: {
    currentLocation: string;
    nextStation: string;
    delayStatus: string;
    estimatedArrivalIST: string;
  } | null;
}

export interface CreateBookingPayload {
  legs: { trainNumber: string; classType: TravelClass }[];
  journeyDate: string;
  passengersCount: number;
  quota?: 'GN' | 'TQ' | 'LD' | 'SS';
  boardingStationCode?: string;
  passengerDetails?: AgentPassengerDetail[];
}

async function getAuthHeaders(user: UserProfile | null): Promise<Record<string, string> | null> {
  if (!user) return null;
  const token = await authService.ensureServerToken(user);
  if (!token) return null;
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export const bookingApiService = {
  async fetchMyBookings(user: UserProfile | null): Promise<{
    ok: boolean;
    bookings: PassengerBooking[];
    error?: string;
  }> {
    const headers = await getAuthHeaders(user);
    if (!headers) {
      return { ok: false, bookings: [], error: 'Sign in required to load your bookings.' };
    }
    try {
      const res = await fetch('/api/bookings/mine', { headers });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        return { ok: false, bookings: [], error: data?.error || 'Failed to fetch bookings.' };
      }
      const data = await res.json();
      return {
        ok: true,
        bookings: Array.isArray(data?.bookings) ? (data.bookings as PassengerBooking[]) : [],
      };
    } catch {
      return { ok: false, bookings: [], error: 'Network error while loading bookings.' };
    }
  },

  async createBooking(
    payload: CreateBookingPayload,
    user: UserProfile | null
  ): Promise<{
    ok: boolean;
    errorCode?: string;
    error?: string;
    booking?: PassengerBooking;
  }> {
    const headers = await getAuthHeaders(user);
    if (!headers) {
      return {
        ok: false,
        errorCode: 'AUTH_REQUIRED',
        error: 'Please sign in before confirming your reservation.',
      };
    }
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          errorCode: data?.errorCode,
          error: data?.error || 'Booking request failed. Please try again.',
        };
      }
      return { ok: true, booking: data.booking as PassengerBooking };
    } catch {
      return { ok: false, error: 'Network error while saving booking to server.' };
    }
  },

  async lookupPnr(pnr: string, user: UserProfile | null): Promise<PnrLookupResponse> {
    const cleaned = pnr.replace(/\s+/g, '');
    if (!/^\d{10}$/.test(cleaned)) {
      return {
        ok: false,
        errorCode: 'INVALID_PNR',
        error: 'Please enter a valid 10-digit Indian Railway PNR number.',
      };
    }
    const headers = await getAuthHeaders(user);
    if (!headers) {
      return {
        ok: false,
        errorCode: 'AUTH_REQUIRED',
        error: 'Please sign in to verify and view your PNR details.',
      };
    }
    try {
      const res = await fetch(`/api/bookings/pnr/${encodeURIComponent(cleaned)}`, { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          errorCode: data?.errorCode,
          error: data?.error || `No booking found for PNR ${cleaned}.`,
        };
      }
      return data as PnrLookupResponse;
    } catch {
      return {
        ok: false,
        error: 'Could not reach the SmartRail database for PNR enquiry.',
      };
    }
  },

  async fetchCancellationPreview(
    bookingId: string,
    user: UserProfile | null
  ): Promise<{
    ok: boolean;
    error?: string;
    booking?: PassengerBooking;
    estimate?: CancellationEstimate;
  }> {
    const headers = await getAuthHeaders(user);
    if (!headers) {
      return { ok: false, error: 'Please sign in to check cancellation charges.' };
    }
    try {
      const res = await fetch(
        `/api/bookings/${encodeURIComponent(bookingId)}/cancellation-preview`,
        { headers }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return { ok: false, error: data?.error || 'Could not compute cancellation estimate.' };
      }
      return {
        ok: true,
        booking: data.booking as PassengerBooking,
        estimate: data.estimate as CancellationEstimate,
      };
    } catch {
      return { ok: false, error: 'Network error while fetching cancellation estimate.' };
    }
  },

  async cancelBooking(
    bookingId: string,
    reason: string,
    user: UserProfile | null
  ): Promise<{
    ok: boolean;
    errorCode?: string;
    error?: string;
    booking?: PassengerBooking;
    estimate?: CancellationEstimate;
  }> {
    const headers = await getAuthHeaders(user);
    if (!headers) {
      return {
        ok: false,
        errorCode: 'AUTH_REQUIRED',
        error: 'Please sign in before cancelling your booking.',
      };
    }
    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ confirmed: true, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          errorCode: data?.errorCode,
          error: data?.error || 'Cancellation could not be completed.',
        };
      }
      return {
        ok: true,
        booking: data.booking as PassengerBooking,
        estimate: data.estimate as CancellationEstimate,
      };
    } catch {
      return { ok: false, error: 'Network error while submitting cancellation request.' };
    }
  },
};
