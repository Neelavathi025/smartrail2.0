import {
  BookingTrackingRecord,
  BookingTrackingSummary,
  DemoJourneyStage,
  PersistedAlertPreferences,
  PersistedSmartAlert,
  SmartAlertThreshold,
  UserProfile,
} from '../types/railway';
import { authService } from './authService';

async function getAuthHeaders(user: UserProfile | null): Promise<Record<string, string> | null> {
  if (!user) return null;
  const token = await authService.ensureServerToken(user);
  if (!token) return null;
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export const liveTrackingApiService = {
  async listMyTrackableBookings(user: UserProfile | null): Promise<{
    ok: boolean;
    errorCode?: string;
    error?: string;
    bookings: BookingTrackingSummary[];
  }> {
    const headers = await getAuthHeaders(user);
    if (!headers) {
      return {
        ok: false,
        errorCode: 'AUTH_REQUIRED',
        error: 'Please sign in to view tracking for your booked journeys.',
        bookings: [],
      };
    }
    try {
      const res = await fetch('/api/live-tracking/bookings', { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          errorCode: data?.errorCode,
          error: data?.error || 'Could not load booked journeys for tracking.',
          bookings: [],
        };
      }
      return {
        ok: true,
        bookings: Array.isArray(data.bookings) ? (data.bookings as BookingTrackingSummary[]) : [],
      };
    } catch {
      return {
        ok: false,
        error: 'Network error while loading live tracking bookings.',
        bookings: [],
      };
    }
  },

  async fetchBookingTracking(
    bookingId: string,
    user: UserProfile | null
  ): Promise<{
    ok: boolean;
    errorCode?: string;
    error?: string;
    tracking?: BookingTrackingRecord;
  }> {
    const headers = await getAuthHeaders(user);
    if (!headers) {
      return {
        ok: false,
        errorCode: 'AUTH_REQUIRED',
        error: 'Sign in required to access your journey tracking.',
      };
    }
    try {
      const res = await fetch(`/api/live-tracking/bookings/${encodeURIComponent(bookingId)}`, {
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          errorCode: data?.errorCode,
          error: data?.error || 'Tracking data could not be loaded for this booking.',
        };
      }
      return { ok: true, tracking: data.tracking as BookingTrackingRecord };
    } catch {
      return { ok: false, error: 'Network error while fetching tracking status.' };
    }
  },

  async setDemoStage(
    bookingId: string,
    stage: DemoJourneyStage,
    user: UserProfile | null
  ): Promise<{
    ok: boolean;
    error?: string;
    tracking?: BookingTrackingRecord;
    createdAlerts?: PersistedSmartAlert[];
  }> {
    const headers = await getAuthHeaders(user);
    if (!headers) {
      return { ok: false, error: 'Sign in required to update demonstration stage.' };
    }
    try {
      const res = await fetch(
        `/api/live-tracking/bookings/${encodeURIComponent(bookingId)}/stage`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ stage }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return { ok: false, error: data?.error || 'Could not update journey update stage.' };
      }
      return {
        ok: true,
        tracking: data.tracking as BookingTrackingRecord,
        createdAlerts: Array.isArray(data.createdAlerts)
          ? (data.createdAlerts as PersistedSmartAlert[])
          : [],
      };
    } catch {
      return { ok: false, error: 'Network error while updating journey stage.' };
    }
  },

  async saveAlertPreferences(
    bookingId: string,
    patch: Partial<{
      enabled: boolean;
      alerts: Partial<Record<SmartAlertThreshold, boolean>>;
      browserNotificationsEnabled: boolean;
    }>,
    user: UserProfile | null
  ): Promise<{
    ok: boolean;
    error?: string;
    preferences?: PersistedAlertPreferences;
    createdAlerts?: PersistedSmartAlert[];
    alerts?: PersistedSmartAlert[];
  }> {
    const headers = await getAuthHeaders(user);
    if (!headers) {
      return { ok: false, error: 'Sign in required to update alert preferences.' };
    }
    try {
      const res = await fetch(
        `/api/live-tracking/bookings/${encodeURIComponent(bookingId)}/alerts/preferences`,
        {
          method: 'PUT',
          headers,
          body: JSON.stringify(patch),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return { ok: false, error: data?.error || 'Could not save alert preferences.' };
      }
      return {
        ok: true,
        preferences: data.preferences as PersistedAlertPreferences,
        createdAlerts: Array.isArray(data.createdAlerts)
          ? (data.createdAlerts as PersistedSmartAlert[])
          : [],
        alerts: Array.isArray(data.alerts) ? (data.alerts as PersistedSmartAlert[]) : [],
      };
    } catch {
      return { ok: false, error: 'Network error while saving alert settings.' };
    }
  },

  async acknowledgeAlert(
    bookingId: string,
    alertId: string,
    user: UserProfile | null
  ): Promise<{ ok: boolean; alerts?: PersistedSmartAlert[] }> {
    const headers = await getAuthHeaders(user);
    if (!headers) return { ok: false };
    try {
      const res = await fetch(
        `/api/live-tracking/bookings/${encodeURIComponent(bookingId)}/alerts/${encodeURIComponent(
          alertId
        )}/acknowledge`,
        { method: 'POST', headers }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) return { ok: false };
      return { ok: true, alerts: data.alerts as PersistedSmartAlert[] };
    } catch {
      return { ok: false };
    }
  },

  async resetAlerts(
    bookingId: string,
    user: UserProfile | null
  ): Promise<{ ok: boolean; alerts?: PersistedSmartAlert[] }> {
    const headers = await getAuthHeaders(user);
    if (!headers) return { ok: false };
    try {
      const res = await fetch(
        `/api/live-tracking/bookings/${encodeURIComponent(bookingId)}/alerts/reset`,
        { method: 'POST', headers }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) return { ok: false };
      return { ok: true, alerts: [] };
    } catch {
      return { ok: false };
    }
  },
};
