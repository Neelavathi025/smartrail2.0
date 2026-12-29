import { ChatMessage, PassengerBooking, UserProfile } from '../types/railway';
import { authService } from './authService';
import { LiveTrackingSnapshot } from './trackingEngine';

export interface AssistantRequestOptions {
  user?: UserProfile | null;
  history?: ChatMessage[];
  trackingSnapshot?: LiveTrackingSnapshot | null;
  pendingConfirmationToken?: string | null;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function syncBookingsWithServer(
  user: UserProfile | null,
  bookings: PassengerBooking[]
): Promise<void> {
  if (!user) return;
  const token = await authService.ensureServerToken(user);
  if (!token) return;
  try {
    await fetch('/api/bookings/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ bookings }),
    });
  } catch {
    // Non-fatal background sync
  }
}

/**
 * Calls the server-side Gemini booking agent (`/api/assistant/chat`), which executes
 * real backend functions for search, connecting routes, availability, fares, PNR,
 * bookings, and simulated live tracking.
 */
export async function sendAssistantMessage(
  prompt: string,
  options?: AssistantRequestOptions
): Promise<ChatMessage> {
  const timestamp = nowTimeLabel();
  const token = options?.user ? await authService.ensureServerToken(options.user) : null;

  const history = (options?.history || [])
    .filter((m) => m.id !== 'welcome-1')
    .slice(-10)
    .map((m) => ({
      role: m.role,
      content: m.content,
    }));

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const response = await fetch('/api/assistant/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message: prompt,
        history,
        trackingSnapshot: options?.trackingSnapshot || null,
        pendingConfirmationToken: options?.pendingConfirmationToken || null,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      return {
        id: `msg-err-${Date.now()}`,
        role: 'assistant',
        timestamp,
        content:
          data?.error ||
          'Unable to reach the SmartRail AI booking agent right now. Please try again in a moment.',
      };
    }

    const actions: ChatMessage['actions'] = [];
    if (data?.errorCode === 'AUTH_REQUIRED') {
      actions.push({
        label: 'Sign In / Register',
        route: 'auth',
      });
    } else if (Array.isArray(data?.confirmedTickets) && data.confirmedTickets.length > 0) {
      actions.push({
        label: 'View My Bookings',
        route: 'passenger-dashboard',
        passengerSection: 'bookings',
      });
      actions.push({
        label: 'Track Live Journey',
        route: 'passenger-dashboard',
        passengerSection: 'live',
      });
    } else if (Array.isArray(data?.toolsUsed) && data.toolsUsed.includes('get_live_tracking')) {
      actions.push({
        label: 'Open Live Journey',
        route: 'passenger-dashboard',
        passengerSection: 'live',
      });
    } else if (Array.isArray(data?.toolsUsed) && data.toolsUsed.includes('get_pnr_status')) {
      actions.push({
        label: 'Open PNR Enquiry',
        route: 'passenger-dashboard',
        passengerSection: 'pnr',
      });
    }

    return {
      id: `msg-${Date.now()}`,
      role: 'assistant',
      timestamp,
      content:
        data?.reply ||
        'No response was returned from the booking assistant. Please try again.',
      toolsUsed: Array.isArray(data?.toolsUsed) ? data.toolsUsed : undefined,
      routeOptions: Array.isArray(data?.routeOptions) ? data.routeOptions : undefined,
      pendingBooking: data?.pendingBooking || undefined,
      confirmedTickets: Array.isArray(data?.confirmedTickets)
        ? data.confirmedTickets
        : undefined,
      bookingsList: Array.isArray(data?.bookingsList) ? data.bookingsList : undefined,
      errorCode: data?.errorCode || undefined,
      actions: actions.length > 0 ? actions : undefined,
    };
  } catch {
    return {
      id: `msg-net-${Date.now()}`,
      role: 'assistant',
      timestamp,
      content:
        'Could not connect to the SmartRail AI booking backend. Verify the server is running and try again.',
    };
  }
}

export async function confirmPendingAgentBooking(
  confirmationToken: string,
  user: UserProfile | null
): Promise<{
  ok: boolean;
  tickets?: PassengerBooking[];
  error?: string;
  errorCode?: string;
  alreadyProcessed?: boolean;
}> {
  if (!user) {
    return {
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in before confirming your booking.',
    };
  }
  const token = await authService.ensureServerToken(user);
  if (!token) {
    return {
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Could not verify your passenger session. Please sign in again.',
    };
  }

  try {
    const response = await fetch('/api/bookings/confirm-agent', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        confirmationToken,
        confirmed: true,
      }),
    });
    const data = await response.json();
    if (!response.ok || !data?.ok) {
      return {
        ok: false,
        errorCode: data?.errorCode,
        error: data?.error || 'Could not confirm booking.',
      };
    }
    return {
      ok: true,
      tickets: data.tickets as PassengerBooking[],
      alreadyProcessed: Boolean(data.alreadyProcessed),
    };
  } catch {
    return {
      ok: false,
      error: 'Network error while confirming booking. Please try again.',
    };
  }
}
