import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Download,
  GitBranch,
  MessageSquareText,
  Send,
  ShieldCheck,
  TicketCheck,
  Trash2,
  X,
} from 'lucide-react';
import { formatCurrency, formatDateDMY, formatDuration } from '../data/seedData';
import {
  confirmPendingAgentBooking,
  sendAssistantMessage,
} from '../services/assistantService';
import { downloadTicketPdf } from '../services/ticketPdfService';
import { LiveTrackingSnapshot } from '../services/trackingEngine';
import {
  AgentPendingBooking,
  AgentRouteOption,
  ChatAction,
  ChatMessage,
  PassengerBooking,
  Station,
  UserProfile,
} from '../types/railway';

interface AssistantWidgetProps {
  isOpen: boolean;
  user: UserProfile | null;
  stations?: Station[];
  prefillPrompt?: string;
  activeTrackingSnapshot?: LiveTrackingSnapshot | null;
  onToggle: (open: boolean) => void;
  onClearPrefill: () => void;
  onAction: (action: ChatAction) => void;
  onBookingsConfirmed: (tickets: PassengerBooking[]) => void;
  onRequireAuth: () => void;
}

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome-1',
  role: 'assistant',
  content:
    'Welcome to the SmartRail 2.0 Enquiry Counter. Ask me to find direct or connecting Indian trains, compare cheapest or fastest routes, check seat availability, inspect your PNR or bookings, or guide you through a confirmed ticket booking (demonstration data).',
  timestamp: 'Ready',
};

const SUGGESTED_PROMPTS = [
  'Find trains from Bengaluru to Chennai tomorrow',
  'Show connecting trains from MYS to NDLS',
  'I need to reach Mysuru before 10 AM',
  'Show trains with available sleeper seats',
  'Find the cheapest journey from SBC to CSMT',
  'Check my PNR status',
  'Show my previous bookings',
  'Where is my train currently?',
];

function storageKeyForUser(user: UserProfile | null): string {
  return `smartrail_assistant_history_v2_in_${user ? user.id : 'guest'}`;
}

function loadHistory(user: UserProfile | null): ChatMessage[] {
  try {
    const raw = localStorage.getItem(storageKeyForUser(user));
    if (!raw) return [WELCOME_MESSAGE];
    const parsed = JSON.parse(raw) as ChatMessage[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [WELCOME_MESSAGE];
  } catch {
    return [WELCOME_MESSAGE];
  }
}

function saveHistory(user: UserProfile | null, messages: ChatMessage[]): void {
  try {
    // Keep last 30 turns to avoid storage bloat
    localStorage.setItem(storageKeyForUser(user), JSON.stringify(messages.slice(-30)));
  } catch {
    // Ignore storage quota errors
  }
}

function formatTime(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function AssistantWidget({
  isOpen,
  user,
  stations,
  prefillPrompt,
  activeTrackingSnapshot,
  onToggle,
  onClearPrefill,
  onAction,
  onBookingsConfirmed,
  onRequireAuth,
}: AssistantWidgetProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadHistory(user));
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirmingToken, setConfirmingToken] = useState<string | null>(null);
  const [activePendingToken, setActivePendingToken] = useState<string | null>(null);
  const [consumedTokens, setConsumedTokens] = useState<Set<string>>(() => new Set());
  const endRef = useRef<HTMLDivElement>(null);

  // Switch isolated conversation history when active user changes
  useEffect(() => {
    setMessages(loadHistory(user));
    setActivePendingToken(null);
  }, [user?.id]);

  // Persist history on change
  useEffect(() => {
    saveHistory(user, messages);
  }, [messages, user?.id]);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, isOpen]);

  const sendPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: formatTime(),
    };

    const nextHistory = [...messages, userMessage];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const reply = await sendAssistantMessage(trimmed, {
        user,
        history: messages,
        trackingSnapshot: activeTrackingSnapshot,
        pendingConfirmationToken: activePendingToken,
      });

      if (reply.pendingBooking?.confirmationToken) {
        setActivePendingToken(reply.pendingBooking.confirmationToken);
      }

      if (reply.confirmedTickets && reply.confirmedTickets.length > 0) {
        onBookingsConfirmed(reply.confirmedTickets);
        if (activePendingToken) {
          setConsumedTokens((prev) => new Set(prev).add(activePendingToken));
          setActivePendingToken(null);
        }
      }

      setMessages((prev) => [...prev, reply]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && prefillPrompt) {
      void sendPrompt(prefillPrompt);
      onClearPrefill();
    }
  }, [isOpen, prefillPrompt]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendPrompt(input);
  };

  const handleClearChat = () => {
    setMessages([WELCOME_MESSAGE]);
    setActivePendingToken(null);
    saveHistory(user, [WELCOME_MESSAGE]);
  };

  const handleSelectRoute = (route: AgentRouteOption) => {
    const legDesc = route.legs
      .map((l) => `Train ${l.trainNumber} (${l.classType})`)
      .join(' and ');
    void sendPrompt(
      `I select ${route.label}: ${legDesc}. Please check seat availability for every leg and tell me what passenger details you need to book.`
    );
  };

  const handleConfirmBooking = async (pending: AgentPendingBooking) => {
    if (confirmingToken || consumedTokens.has(pending.confirmationToken)) return;
    setConfirmingToken(pending.confirmationToken);

    try {
      const res = await confirmPendingAgentBooking(pending.confirmationToken, user);
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `msg-cfm-err-${Date.now()}`,
            role: 'assistant',
            timestamp: formatTime(),
            content: res.error || 'Booking confirmation failed. Please try again.',
            errorCode: res.errorCode,
            actions:
              res.errorCode === 'AUTH_REQUIRED'
                ? [{ label: 'Sign In / Register', route: 'auth' }]
                : undefined,
          },
        ]);
        return;
      }

      const tickets = res.tickets || [];
      setConsumedTokens((prev) => new Set(prev).add(pending.confirmationToken));
      setActivePendingToken(null);
      if (tickets.length > 0) {
        onBookingsConfirmed(tickets);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `msg-cfm-ok-${Date.now()}`,
          role: 'assistant',
          timestamp: formatTime(),
          content: res.alreadyProcessed
            ? 'This booking was already confirmed. Here is your existing demonstration e-ticket:'
            : `Your demonstration booking is confirmed! ${tickets.length} ${
                tickets.length === 1 ? 'e-ticket has' : 'e-tickets have'
              } been generated with real database PNR ${tickets.length === 1 ? 'reference' : 'references'}.`,
          confirmedTickets: tickets,
          toolsUsed: ['create_booking'],
          actions: [
            {
              label: 'View My Bookings',
              route: 'passenger-dashboard',
              passengerSection: 'bookings',
            },
            {
              label: 'Track Live Journey',
              route: 'passenger-dashboard',
              passengerSection: 'live',
            },
          ],
        },
      ]);
    } finally {
      setConfirmingToken(null);
    }
  };

  const handleCancelPending = (pending: AgentPendingBooking) => {
    setConsumedTokens((prev) => new Set(prev).add(pending.confirmationToken));
    setActivePendingToken(null);
    setMessages((prev) => [
      ...prev,
      {
        id: `msg-cancel-pending-${Date.now()}`,
        role: 'assistant',
        timestamp: formatTime(),
        content:
          'Okay, I cancelled that pending booking summary without creating any ticket or PNR. Let me know if you would like to pick another train.',
      },
    ]);
  };

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          onClick={() => onToggle(true)}
          aria-label="Open railway enquiry counter"
          className="fixed bottom-5 right-5 z-40 h-11 px-4 rounded-[2px] bg-[#17365D] hover:bg-[#204A7F] text-white border-2 border-[#E5B52B] shadow-[0_6px_18px_-6px_rgba(16,38,66,0.45)] inline-flex items-center gap-2.5 transition-colors cursor-pointer"
        >
          <MessageSquareText className="h-4 w-4 text-[#E5B52B] shrink-0" />
          <span className="font-board text-sm font-bold tracking-[0.06em] uppercase whitespace-nowrap">
            Enquiry Counter
          </span>
        </button>
      )}

      {isOpen && (
        <section
          aria-label="SmartRail railway enquiry counter"
          className="fixed inset-x-3 bottom-3 sm:inset-x-auto sm:bottom-5 sm:right-5 z-50 w-auto sm:w-[440px] h-[84dvh] sm:h-[630px] sm:max-h-[86vh] bg-white rounded-[2px] border-2 border-[#17365D] shadow-[0_14px_34px_-12px_rgba(16,38,66,0.45)] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="bg-[#17365D] border-b-[3px] border-[#E5B52B] text-white px-4 py-3 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <h2 className="font-board text-base font-bold tracking-[0.06em] uppercase text-white truncate">
                SmartRail Enquiry Counter
              </h2>
              <p className="text-[11px] text-[#E5B52B] mt-0.5 truncate">
                {user
                  ? `Passenger: ${user.fullName} · Live Timetable Desk`
                  : 'Guest access · Sign in required to book or view PNRs'}
              </p>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleClearChat}
                title="Clear conversation"
                aria-label="Clear conversation history"
                className="p-1.5 rounded-[2px] text-[#EAE4D6] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onToggle(false)}
                aria-label="Close enquiry counter"
                className="p-1.5 rounded-[2px] text-[#EAE4D6] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Auth Reminder Banner for Guests */}
          {!user && (
            <div className="bg-[#FCF4D9] border-b border-[#E5B52B] px-4 py-2 flex items-center justify-between gap-2 text-[11px] text-[#252A30] shrink-0">
              <span className="truncate font-medium">
                Search works as guest. Sign in to check PNRs or book tickets.
              </span>
              <button
                type="button"
                onClick={() => {
                  onToggle(false);
                  onRequireAuth();
                }}
                className="font-semibold text-[#17365D] underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign in
              </button>
            </div>
          )}

          {/* Conversation Messages */}
          <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-3.5 bg-[#F4F0E6]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                {/* Text Message Slip */}
                <div
                  className={`max-w-[92%] rounded-[2px] px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-line ${
                    msg.role === 'user'
                      ? 'bg-[#17365D] text-white border border-[#102642]'
                      : 'bg-white border border-[#BFB59E] text-[#252A30]'
                  }`}
                >
                  {msg.content}
                </div>

                {/* Subtle Backend Function Calls Used */}
                {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                  <p className="mt-1 px-0.5 font-mono text-[10px] text-[#4F5863]">
                    Desk lookup: {msg.toolsUsed.join(', ')}
                  </p>
                )}

                {/* Recommended Journey Cards */}
                {msg.routeOptions && msg.routeOptions.length > 0 && (
                  <div className="mt-2.5 w-full space-y-2">
                    {msg.routeOptions.slice(0, 4).map((route) => (
                      <div
                        key={route.id}
                        className="bg-white rounded-[2px] border border-[#BFB59E] border-l-[3px] border-l-[#17365D] p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-[#17365D]">
                              {route.kind === 'connecting' && (
                                <GitBranch className="h-3.5 w-3.5 text-[#8C6300] shrink-0" />
                              )}
                              <span className="truncate">{route.label}</span>
                            </div>
                            {route.tags.length > 0 && (
                              <p className="text-[10px] font-semibold text-[#26734D] uppercase tracking-wide mt-0.5">
                                {route.tags.join(' · ')}
                              </p>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-board text-lg leading-none font-bold text-[#17365D] tabular-nums">
                              {formatCurrency(route.totalFarePerPassenger)}
                            </p>
                            <p className="font-mono text-[10px] text-[#4F5863] tabular-nums mt-0.5">
                              {formatDuration(route.totalDurationMinutes)}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-1 text-[11px] text-[#252A30] border-t border-[#EAE4D6] pt-2">
                          {route.legs.map((leg, i) => (
                            <p key={`${route.id}-${leg.trainNumber}-${i}`} className="tabular-nums">
                              <span className="font-mono font-semibold text-[#17365D]">
                                {leg.trainNumber}
                              </span>{' '}
                              <span className="inline-block px-1 bg-[#FCF4D9] border border-[#E5B52B] font-mono text-[10px] font-semibold text-[#252A30] rounded-[2px]">
                                {leg.originCode}
                              </span>{' '}
                              {leg.departureTime} →{' '}
                              <span className="inline-block px-1 bg-[#E6F2EB] border border-[#26734D] font-mono text-[10px] font-semibold text-[#1C573A] rounded-[2px]">
                                {leg.destinationCode}
                              </span>{' '}
                              {leg.arrivalTime} IST · {leg.classType} ({leg.availabilityLabel})
                            </p>
                          ))}
                          {route.interchanges.length > 0 && (
                            <p className="text-[10px] font-medium text-[#8C6300]">
                              Change at:{' '}
                              {route.interchanges
                                .map((ic) => `${ic.stationCode} (${formatDuration(ic.waitMinutes)} halt)`)
                                .join(', ')}
                            </p>
                          )}
                        </div>

                        <p className="text-[11px] text-[#4F5863] leading-snug">{route.reason}</p>

                        <button
                          type="button"
                          onClick={() => handleSelectRoute(route)}
                          disabled={loading}
                          className="w-full py-1.5 px-3 rounded-[2px] bg-[#17365D] hover:bg-[#204A7F] disabled:opacity-50 text-white font-board text-xs font-bold tracking-[0.06em] uppercase inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <span>Select Journey</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Pending Booking Summary Card (Ticket-Style Explicit Confirmation Gate) */}
                {msg.pendingBooking && (
                  <div className="mt-2.5 w-full bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
                    <div className="bg-[#17365D] border-b-2 border-[#E5B52B] px-3.5 py-2 flex items-center justify-between gap-2 text-white">
                      <span className="inline-flex items-center gap-1.5 font-board text-xs font-bold tracking-[0.06em] uppercase">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#E5B52B]" />
                        <span>Review &amp; Confirm Ticket</span>
                      </span>
                      <span className="font-mono text-[10px] text-[#E5B52B]">
                        {formatDateDMY(msg.pendingBooking.journeyDate)}
                      </span>
                    </div>

                    <div className="p-3.5 space-y-2.5">
                      <div className="space-y-1.5 text-[11px] text-[#252A30] pb-2.5 ticket-seam">
                        {msg.pendingBooking.legs.map((leg, i) => (
                          <div key={`${leg.trainNumber}-${i}`} className="flex justify-between gap-2">
                            <span className="min-w-0 truncate">
                              <strong className="font-mono text-[#17365D]">{leg.trainNumber}</strong>{' '}
                              {leg.originCode}→{leg.destinationCode} ({leg.classType} ·{' '}
                              {leg.availabilityLabel})
                            </span>
                            <span className="font-mono font-semibold tabular-nums shrink-0 text-[#17365D]">
                              {formatCurrency(leg.farePerPassenger)}/pax
                            </span>
                          </div>
                        ))}
                        <p className="text-[#4F5863] pt-1">
                          Passengers ({msg.pendingBooking.passengersCount}, {msg.pendingBooking.quota}):{' '}
                          {msg.pendingBooking.passengerDetails
                            .map((p) => `${p.name} (${p.age}/${p.gender[0]})`)
                            .join(', ')}
                        </p>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-0.5">
                        <span className="text-[#4F5863] font-medium">Total Fare (Demo INR)</span>
                        <span className="font-board text-xl leading-none font-bold text-[#17365D] tabular-nums">
                          {formatCurrency(msg.pendingBooking.totalFare)}
                        </span>
                      </div>

                      {consumedTokens.has(msg.pendingBooking.confirmationToken) ? (
                        <p className="text-[11px] font-medium text-[#26734D]">
                          This reservation slip has been processed or cancelled.
                        </p>
                      ) : (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleConfirmBooking(msg.pendingBooking!)}
                            disabled={confirmingToken === msg.pendingBooking.confirmationToken}
                            className="flex-1 py-2 px-3 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] disabled:opacity-50 text-white font-board text-xs font-bold tracking-[0.06em] uppercase transition-colors cursor-pointer"
                          >
                            {confirmingToken === msg.pendingBooking.confirmationToken
                              ? 'Confirming...'
                              : 'Confirm & Book Ticket'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancelPending(msg.pendingBooking!)}
                            disabled={confirmingToken === msg.pendingBooking.confirmationToken}
                            className="py-2 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] hover:bg-[#EAE4D6] text-xs font-semibold text-[#252A30] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                      <p className="text-[10px] text-[#4F5863]">
                        Demonstration booking only — no real payment is charged.
                      </p>
                    </div>
                  </div>
                )}

                {/* Confirmed E-Ticket Card(s) */}
                {msg.confirmedTickets && msg.confirmedTickets.length > 0 && (
                  <div className="mt-2.5 w-full space-y-2">
                    {msg.confirmedTickets.map((ticket) => (
                      <div
                        key={ticket.id}
                        className="bg-[#E6F2EB] rounded-[2px] border-2 border-[#26734D] overflow-hidden"
                      >
                        <div className="bg-[#26734D] text-white px-3 py-1.5 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-board text-xs font-bold tracking-[0.06em] uppercase">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>E-Ticket ({ticket.status})</span>
                          </span>
                          <span className="font-mono text-xs font-bold tabular-nums">
                            PNR {ticket.pnr}
                          </span>
                        </div>
                        <div className="p-3 space-y-1.5">
                          <p className="font-board text-sm font-bold text-[#17365D]">
                            {ticket.trainNumber} · {ticket.trainName}
                          </p>
                          <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#252A30] tabular-nums">
                            <span>
                              {ticket.originCode} {ticket.departureTime} → {ticket.destinationCode}{' '}
                              {ticket.arrivalTime} IST
                            </span>
                            <span className="text-right font-mono">
                              {formatDateDMY(ticket.journeyDate)}
                            </span>
                            <span>
                              Class {ticket.classType} · Coach {ticket.coach}
                            </span>
                            <span className="text-right font-mono font-semibold text-[#17365D]">
                              {formatCurrency(ticket.totalFare)}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#1C573A] pt-1 border-t border-[#26734D]/20">
                            <TicketCheck className="inline h-3.5 w-3.5 mr-1 text-[#26734D]" />
                            Berths: {ticket.seats} · Quota {ticket.quota} · {ticket.platform}
                          </p>
                          <div className="pt-1.5 flex items-center justify-between gap-2">
                            <span className="text-[10px] font-mono text-[#1C573A]">
                              Demo ticket · Not valid for travel
                            </span>
                            <button
                              type="button"
                              onClick={() => void downloadTicketPdf(ticket, stations)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-[#17365D] hover:bg-[#204A7F] text-white font-board text-[11px] font-bold uppercase tracking-[0.05em] cursor-pointer"
                            >
                              <Download className="h-3 w-3" />
                              <span>Download PDF</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Previous Bookings / PNR Read-only Summary List */}
                {msg.bookingsList && msg.bookingsList.length > 0 && (
                  <div className="mt-2.5 w-full space-y-1.5">
                    {msg.bookingsList.slice(0, 4).map((b) => (
                      <div
                        key={b.id}
                        className="bg-white rounded-[2px] border border-[#BFB59E] px-3 py-2 text-[11px] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-mono font-semibold text-[#17365D] tabular-nums">
                            PNR {b.pnr} · {b.status}
                          </p>
                          <p className="text-[#4F5863] truncate">
                            {b.trainNumber} {b.originCode}→{b.destinationCode} ·{' '}
                            {formatDateDMY(b.journeyDate)}
                          </p>
                        </div>
                        <span className="font-mono font-semibold text-[#17365D] tabular-nums shrink-0">
                          {formatCurrency(b.totalFare)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Navigation Action Buttons */}
                {msg.actions && msg.actions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5 max-w-[95%]">
                    {msg.actions.map((action) => (
                      <button
                        key={action.label}
                        type="button"
                        onClick={() => {
                          if (action.prompt) {
                            void sendPrompt(action.prompt);
                          } else {
                            onAction(action);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-white border border-[#17365D] hover:bg-[#FCF4D9] text-xs font-semibold text-[#17365D] transition-colors cursor-pointer"
                      >
                        <span>{action.label}</span>
                        <ArrowUpRight className="h-3 w-3 text-[#26734D]" />
                      </button>
                    ))}
                  </div>
                )}

                <span className="mt-1 px-0.5 font-mono text-[10px] text-[#4F5863] tabular-nums">
                  {msg.timestamp}
                </span>
              </div>
            ))}

            {/* Calm Timetable Lookup Status */}
            {loading && (
              <div className="flex items-start" aria-live="polite">
                <div className="bg-white border border-[#17365D]/40 border-l-[3px] border-l-[#E5B52B] rounded-[2px] px-3.5 py-2.5 inline-flex items-center gap-2 text-xs font-medium text-[#252A30]">
                  <span>Checking railway timetable &amp; availability...</span>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Suggested Questions Strip */}
          <div className="px-3.5 py-2 bg-[#EAE4D6] border-t border-[#CFC6B4] flex gap-1.5 overflow-x-auto shrink-0">
            {SUGGESTED_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => void sendPrompt(q)}
                className="px-2.5 py-1 rounded-[2px] bg-white border border-[#BFB59E] hover:border-[#17365D] hover:bg-[#FCF4D9] disabled:opacity-50 text-[11px] font-medium text-[#252A30] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Message Composer */}
          <form
            onSubmit={handleSubmit}
            className="p-3 bg-white border-t-2 border-[#17365D] flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about trains, PNRs, or ticket bookings..."
              aria-label="Message SmartRail enquiry counter"
              className="flex-1 h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm text-[#252A30] focus:bg-white focus:border-[#17365D]"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              aria-label="Send message"
              className="h-10 px-3.5 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] disabled:opacity-40 text-white font-board text-xs font-bold tracking-[0.06em] uppercase inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
            >
              <span>Send</span>
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </section>
      )}
    </>
  );
}
