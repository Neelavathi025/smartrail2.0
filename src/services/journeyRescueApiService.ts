import {
  JourneyRescueBookingSummary,
  JourneyRescueEvaluation,
  RescueScenarioId,
  StationTransferRequirement,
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

export const journeyRescueApiService = {
  async listActiveBookings(user: UserProfile | null): Promise<{
    ok: boolean;
    errorCode?: string;
    error?: string;
    liveProviderConfigured?: boolean;
    mode?: 'verified_live' | 'demonstration';
    bookings: JourneyRescueBookingSummary[];
  }> {
    const headers = await getAuthHeaders(user);
    if (!headers) {
      return {
        ok: false,
        errorCode: 'AUTH_REQUIRED',
        error: 'Please sign in to inspect your active journeys.',
        bookings: [],
      };
    }
    try {
      const res = await fetch('/api/journey-rescue/bookings', { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          errorCode: data?.errorCode,
          error: data?.error || 'Could not load active journeys for Journey Rescue.',
          bookings: [],
        };
      }
      return {
        ok: true,
        liveProviderConfigured: Boolean(data.liveProviderConfigured),
        mode: data.mode,
        bookings: Array.isArray(data.bookings)
          ? (data.bookings as JourneyRescueBookingSummary[])
          : [],
      };
    } catch {
      return {
        ok: false,
        error: 'Network error while loading Journey Rescue bookings.',
        bookings: [],
      };
    }
  },

  async evaluateBooking(
    bookingId: string,
    user: UserProfile | null,
    options: { mode?: 'demo' | 'live'; scenario?: RescueScenarioId } = {}
  ): Promise<{
    ok: boolean;
    errorCode?: string;
    error?: string;
    evaluation?: JourneyRescueEvaluation;
  }> {
    const headers = await getAuthHeaders(user);
    if (!headers) {
      return {
        ok: false,
        errorCode: 'AUTH_REQUIRED',
        error: 'Please sign in to evaluate your connecting journey.',
      };
    }
    const qs = new URLSearchParams();
    if (options.mode) qs.set('mode', options.mode);
    if (options.scenario) qs.set('scenario', options.scenario);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    try {
      const res = await fetch(
        `/api/journey-rescue/bookings/${encodeURIComponent(bookingId)}${suffix}`,
        { headers }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          errorCode: data?.errorCode,
          error: data?.error || 'Could not compute connection feasibility for this booking.',
        };
      }
      return {
        ok: true,
        evaluation: data.evaluation as JourneyRescueEvaluation,
      };
    } catch {
      return {
        ok: false,
        error: 'Network error while evaluating Journey Rescue.',
      };
    }
  },

  async fetchTransferRequirements(): Promise<StationTransferRequirement[]> {
    try {
      const res = await fetch('/api/journey-rescue/transfer-requirements');
      const data = await res.json().catch(() => ({}));
      return Array.isArray(data?.requirements)
        ? (data.requirements as StationTransferRequirement[])
        : [];
    } catch {
      return [];
    }
  },
};
