import { GoogleGenAI } from '@google/genai';
import { getRelativeDate } from '../src/data/seedData.ts';
import type { LiveTrackingSnapshot } from '../src/services/trackingEngine.ts';
import type {
  AgentPendingBooking,
  AgentRouteOption,
  PassengerBooking,
} from '../src/types/railway.ts';
import {
  VerifiedSessionUser,
  executeConfirmedBooking,
  toolCalculateTotalFare,
  toolCancelBooking,
  toolCheckSeatAvailability,
  toolGetLiveTracking,
  toolGetMyBookings,
  toolGetPnrStatus,
  toolGetTrainDetails,
  toolSearchConnectingRoutes,
  toolSearchTrains,
} from './railwayStore.ts';

export interface AgentHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface BookingAgentRequest {
  message: string;
  history?: AgentHistoryTurn[];
  verifiedUser: VerifiedSessionUser | null;
  activeTrackingSnapshot?: LiveTrackingSnapshot | null;
  pendingConfirmationToken?: string | null;
}

export interface BookingAgentResponse {
  reply: string;
  model: string;
  toolsUsed: string[];
  routeOptions?: AgentRouteOption[];
  pendingBooking?: AgentPendingBooking;
  confirmedTickets?: PassengerBooking[];
  bookingsList?: PassengerBooking[];
  errorCode?: string;
}

const BOOKING_AGENT_TOOLS = [
  {
    type: 'function' as const,
    name: 'search_trains',
    description:
      'Search direct Indian railway trains by origin, destination, journey date, passenger count, travel class (SL, 3A, 2A, 1A, CC, EC, 2S), arrival cutoff time (IST HH:MM), availability filter, and sort preference.',
    parameters: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'Origin Indian station name, city, or code (e.g. Bengaluru, SBC, Mumbai, CSMT).' },
        to: { type: 'string', description: 'Destination Indian station name, city, or code (e.g. Chennai, MAS, Mysuru, MYS, Delhi, NDLS).' },
        date: { type: 'string', description: 'Journey date: ISO YYYY-MM-DD, DD-MM-YYYY, or relative ("today", "tomorrow").' },
        passengers: { type: 'integer', description: 'Number of passengers (1-6).' },
        travelClass: { type: 'string', description: 'Optional travel class code: SL, 3A, 2A, 1A, CC, EC, or 2S.' },
        arriveBeforeTime: { type: 'string', description: 'Optional 24-hour IST arrival cutoff HH:MM (e.g. "10:00" for before 10 AM).' },
        departAfterTime: { type: 'string', description: 'Optional 24-hour IST departure minimum HH:MM.' },
        onlyAvailable: { type: 'boolean', description: 'If true, only return trains with AVL confirmed seats for all passengers.' },
        sortBy: { type: 'string', description: 'One of: departure, fare, cheapest, duration, fastest.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'search_connecting_routes',
    description:
      'Find validated connecting Indian railway journeys (1 or 2 interchanges with realistic junction layovers) and compare cheapest, fastest, fewest interchanges, and comfortable transfer options.',
    parameters: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'Origin station name, city, or code.' },
        to: { type: 'string', description: 'Destination station name, city, or code.' },
        date: { type: 'string', description: 'Journey date (YYYY-MM-DD, DD-MM-YYYY, or "tomorrow").' },
        passengers: { type: 'integer', description: 'Number of passengers (1-6).' },
        travelClass: { type: 'string', description: 'Preferred class code: SL, 3A, 2A, 1A, CC, EC, or 2S.' },
        maxInterchanges: { type: 'integer', description: 'Maximum interchanges allowed (1 or 2).' },
      },
      required: ['from', 'to'],
    },
  },
  {
    type: 'function' as const,
    name: 'check_seat_availability',
    description:
      'Check live-simulated seat availability (AVL/RAC/WL), seat counts, maintenance status, and fare per passenger for every train leg in a direct or connecting journey.',
    parameters: {
      type: 'object',
      properties: {
        trainNumbers: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of 5-digit Indian train numbers (one per leg).',
        },
        travelClass: { type: 'string', description: 'Class code: SL, 3A, 2A, 1A, CC, EC, or 2S.' },
        journeyDate: { type: 'string', description: 'Journey date (YYYY-MM-DD, DD-MM-YYYY, or "tomorrow").' },
        passengers: { type: 'integer', description: 'Number of passengers (1-6).' },
      },
      required: ['trainNumbers'],
    },
  },
  {
    type: 'function' as const,
    name: 'calculate_total_fare',
    description:
      'Calculate exact INR total fare for one or more train legs, validate passenger details, check for duplicate bookings, and create a pending booking summary with a confirmationToken. ALWAYS call this BEFORE asking for booking confirmation.',
    parameters: {
      type: 'object',
      properties: {
        legs: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              trainNumber: { type: 'string', description: '5-digit Indian train number.' },
              classType: { type: 'string', description: 'Class code: SL, 3A, 2A, 1A, CC, EC, or 2S.' },
            },
            required: ['trainNumber', 'classType'],
          },
          description: 'One or more journey legs.',
        },
        passengers: { type: 'integer', description: 'Number of passengers (1-6).' },
        quota: { type: 'string', description: 'Quota code: GN (General), TQ (Tatkal), LD (Ladies), SS (Senior Citizen).' },
        journeyDate: { type: 'string', description: 'Journey date (YYYY-MM-DD, DD-MM-YYYY, or "tomorrow").' },
        passengerDetails: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Full passenger name.' },
              age: { type: 'integer', description: 'Passenger age in years.' },
              gender: { type: 'string', description: 'Male, Female, or Other.' },
              berthPreference: { type: 'string', description: 'Optional berth preference: LB, MB, UB, SL, SU, WS, AS.' },
            },
            required: ['name', 'age', 'gender'],
          },
        },
      },
      required: ['legs', 'passengers'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_train_details',
    description:
      'Get full schedule, timings (IST), halts, distance, amenities, classes, fares, availability, and simulated live tracking for a specific train number or name.',
    parameters: {
      type: 'object',
      properties: {
        trainNumberOrName: { type: 'string', description: '5-digit train number (e.g. "12028") or name (e.g. "Shatabdi").' },
      },
      required: ['trainNumberOrName'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_pnr_status',
    description:
      'Check status of a 10-digit Indian Railway PNR belonging to the signed-in passenger.',
    parameters: {
      type: 'object',
      properties: {
        pnr: { type: 'string', description: '10-digit Indian Railway PNR reference number.' },
      },
      required: ['pnr'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_my_bookings',
    description:
      'Retrieve previous and upcoming bookings strictly belonging to the currently signed-in passenger.',
    parameters: {
      type: 'object',
      properties: {
        statusFilter: { type: 'string', description: 'Optional status filter: all, confirmed, rac, waitlisted, completed, cancelled.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_live_tracking',
    description:
      'Retrieve simulated live train location, previous stations, next station, remaining distance/minutes, delay status, and estimated arrival time in IST.',
    parameters: {
      type: 'object',
      properties: {
        trainNumber: { type: 'string', description: 'Optional 5-digit train number.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'create_booking',
    description:
      'Finalize and persist a real booking in the database using a server-issued confirmationToken from calculate_total_fare. ONLY call this AFTER the passenger explicitly confirmed the complete booking summary.',
    parameters: {
      type: 'object',
      properties: {
        confirmationToken: { type: 'string', description: 'Exact confirmationToken returned by calculate_total_fare.' },
        passengerConfirmed: { type: 'boolean', description: 'Must be true only when passenger explicitly confirmed.' },
      },
      required: ['confirmationToken', 'passengerConfirmed'],
    },
  },
  {
    type: 'function' as const,
    name: 'cancel_booking',
    description:
      'Cancel a passenger-owned booking by its 10-digit PNR. Ask for explicit confirmation before setting passengerConfirmed=true.',
    parameters: {
      type: 'object',
      properties: {
        pnr: { type: 'string', description: '10-digit PNR number to cancel.' },
        passengerConfirmed: { type: 'boolean', description: 'True only if the passenger explicitly confirmed cancellation.' },
      },
      required: ['pnr', 'passengerConfirmed'],
    },
  },
];

function isExplicitConfirmationMessage(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (lower.includes('cancel') || lower.includes('no') || lower.includes('wait') || lower.includes('stop')) {
    // Allow "confirm cancellation" separately
    if (lower.includes('confirm') && lower.includes('cancel')) return true;
    return false;
  }
  return /\b(yes|confirm|confirmed|book it|proceed|go ahead|complete booking|confirm booking|yes please|sure book)\b/.test(
    lower
  );
}

function buildSystemInstruction(verifiedUser: VerifiedSessionUser | null): string {
  const todayISO = getRelativeDate(0);
  const tomorrowISO = getRelativeDate(1);
  const userState = verifiedUser
    ? `SIGNED_IN_PASSENGER: ${verifiedUser.fullName} (${verifiedUser.email}, role: ${verifiedUser.role}).`
    : 'SIGNED_IN_PASSENGER: NONE (Guest). Tell the passenger they need to sign in before viewing private bookings, checking PNR status, or confirming a ticket booking.';

  return [
    'You are the SmartRail 2.0 AI-Powered Indian Railway Booking Agent.',
    `TODAY_DATE: ${todayISO}. TOMORROW_DATE: ${tomorrowISO}.`,
    userState,
    '',
    'NETWORK & TERMINOLOGY:',
    '- Official Indian Railway stations in the network: SBC (KSR Bengaluru City), YPR (Yesvantpur Jn), MAS (Chennai Central), MYS (Mysuru Jn), HYB (Hyderabad Deccan), NDLS (New Delhi), CSMT (Mumbai CSMT), HWH (Howrah Jn), ERS (Ernakulam Jn), PUNE (Pune Jn).',
    '- Indian travel classes: SL (Sleeper), 3A (AC 3 Tier), 2A (AC 2 Tier), 1A (AC First Class), CC (AC Chair Car), EC (Executive Chair Car), 2S (Second Sitting).',
    '- Always format dates as DD-MM-YYYY, times in 24-hour IST, fares in Indian Rupees (₹), PNRs as 10-digit numbers, and availability using AVL/RAC/WL.',
    '',
    'STRICT GROUNDING & SAFETY RULES:',
    '1. ALWAYS call the provided backend functions to retrieve trains, connecting routes, fares, availability, live tracking, PNR status, and bookings.',
    '2. NEVER invent train numbers, schedules, fares, seat availability, PNR numbers, payment confirmations, or live locations.',
    '3. Whenever direct search returns zero results or a user asks for connecting/alternative routes, automatically call search_connecting_routes too.',
    '4. Compare journeys clearly by cheapest, fastest, fewest interchanges, and comfortable transfer wait time, and explain WHY you recommend an option.',
    '5. Missing details: if the user has not specified origin, destination, date, class, or passenger details needed for booking, politely ask for the missing information.',
    '6. BOOKING WORKFLOW (follow strictly in order):',
    '   - Search direct & connecting routes -> present alternatives -> let passenger select -> call check_seat_availability for EVERY train leg -> collect passenger details (name, age, gender) & quota -> call calculate_total_fare -> present complete summary & ask for EXPLICIT confirmation -> ONLY after explicit confirmation call create_booking with the exact confirmationToken.',
    '7. Never say a ticket is booked or paid unless create_booking returns ok=true with real PNR(s). Clearly state all data is SmartRail 2.0 demonstration data (not live IRCTC / NTES / real payment).',
    '8. Keep responses crisp, structured, helpful, and readable inside a compact chat panel.',
  ].join('\n');
}

function buildInputSteps(
  message: string,
  history: AgentHistoryTurn[] = [],
  pendingConfirmationToken?: string | null
) {
  const recent = history.slice(-10);
  const steps: Array<{
    type: 'user_input' | 'model_output';
    content: Array<{ type: 'text'; text: string }>;
  }> = [];

  for (const turn of recent) {
    if (!turn.content || typeof turn.content !== 'string') continue;
    steps.push({
      type: turn.role === 'user' ? 'user_input' : 'model_output',
      content: [{ type: 'text', text: turn.content.slice(0, 2000) }],
    });
  }

  const contextHint = pendingConfirmationToken
    ? `\n\n[Active pending booking confirmationToken: ${pendingConfirmationToken}]`
    : '';

  steps.push({
    type: 'user_input',
    content: [{ type: 'text', text: `${message}${contextHint}` }],
  });

  return steps;
}

export async function runBookingAgent(
  ai: GoogleGenAI,
  req: BookingAgentRequest
): Promise<BookingAgentResponse> {
  const systemInstruction = buildSystemInstruction(req.verifiedUser);
  const toolsUsed: string[] = [];
  let routeOptions: AgentRouteOption[] | undefined;
  let pendingBooking: AgentPendingBooking | undefined;
  let confirmedTickets: PassengerBooking[] | undefined;
  let bookingsList: PassengerBooking[] | undefined;
  let errorCode: string | undefined;

  const userExplicitlyConfirmed = isExplicitConfirmationMessage(req.message);
  const explicitCancelConfirmed =
    req.message.toLowerCase().includes('confirm') && req.message.toLowerCase().includes('cancel');

  // Conversation buffer for stateless (store: false) multi-turn tool continuation
  const conversationInput: unknown[] = buildInputSteps(
    req.message,
    req.history,
    req.pendingConfirmationToken
  );

  let finalReply = '';
  const MAX_TOOL_ROUNDS = 5;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: conversationInput as never,
      system_instruction: systemInstruction,
      tools: BOOKING_AGENT_TOOLS,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const steps = interaction.steps ?? [];
    const functionCalls = steps.filter(
      (step): step is Extract<typeof step, { type: 'function_call' }> =>
        step.type === 'function_call'
    );

    if (functionCalls.length === 0) {
      finalReply = interaction.output_text?.trim() || '';
      break;
    }

    const resultSteps = functionCalls.map((call) => {
      const args = (call.arguments || {}) as Record<string, unknown>;
      toolsUsed.push(call.name);
      let output: unknown;

      switch (call.name) {
        case 'search_trains': {
          const res = toolSearchTrains(args);
          if (res.routeOptions && res.routeOptions.length > 0) {
            routeOptions = [...(routeOptions || []), ...res.routeOptions].slice(0, 6);
          }
          output = res;
          break;
        }
        case 'search_connecting_routes': {
          const res = toolSearchConnectingRoutes(args);
          if (res.routeOptions && res.routeOptions.length > 0) {
            routeOptions = [...(routeOptions || []), ...res.routeOptions].slice(0, 6);
          }
          output = res;
          break;
        }
        case 'check_seat_availability': {
          output = toolCheckSeatAvailability(args);
          break;
        }
        case 'calculate_total_fare': {
          const res = toolCalculateTotalFare(args, req.verifiedUser);
          if (res.pendingBooking) {
            pendingBooking = res.pendingBooking;
          }
          if (res.nextStep === 'ASK_USER_TO_SIGN_IN') {
            errorCode = 'AUTH_REQUIRED';
          }
          output = res;
          break;
        }
        case 'get_train_details': {
          output = toolGetTrainDetails(args);
          break;
        }
        case 'get_pnr_status': {
          const res = toolGetPnrStatus(args, req.verifiedUser);
          if (res.errorCode) errorCode = res.errorCode;
          if (res.ok && res.booking) {
            bookingsList = [res.booking];
          }
          output = res;
          break;
        }
        case 'get_my_bookings': {
          const res = toolGetMyBookings(args, req.verifiedUser);
          if (res.errorCode) errorCode = res.errorCode;
          if (res.ok && res.rawBookings) {
            bookingsList = res.rawBookings;
          }
          output = {
            ok: res.ok,
            error: res.error,
            errorCode: res.errorCode,
            count: res.count,
            bookings: res.bookings,
          };
          break;
        }
        case 'get_live_tracking': {
          output = toolGetLiveTracking(
            args.trainNumber ? String(args.trainNumber) : undefined,
            req.activeTrackingSnapshot
          );
          break;
        }
        case 'create_booking': {
          const token = String(args.confirmationToken || req.pendingConfirmationToken || '').trim();
          const modelClaimsConfirmed = args.passengerConfirmed === true;
          if (!req.verifiedUser) {
            errorCode = 'AUTH_REQUIRED';
            output = {
              ok: false,
              errorCode: 'AUTH_REQUIRED',
              error: 'Authentication is required before creating a booking.',
            };
          } else if (!modelClaimsConfirmed || !userExplicitlyConfirmed) {
            output = {
              ok: false,
              status: 'CONFIRMATION_REQUIRED',
              error:
                'Explicit passenger confirmation has NOT been received yet. Present the full booking summary and wait for the passenger to explicitly confirm before calling create_booking.',
            };
          } else {
            const res = executeConfirmedBooking(token, req.verifiedUser);
            if (res.errorCode) errorCode = res.errorCode;
            if (res.ok && res.tickets) {
              confirmedTickets = res.tickets;
              pendingBooking = undefined;
            }
            output = res;
          }
          break;
        }
        case 'cancel_booking': {
          const res = toolCancelBooking(args, req.verifiedUser, explicitCancelConfirmed);
          if (res.errorCode) errorCode = res.errorCode;
          output = res;
          break;
        }
        default: {
          output = { error: `Unknown backend function: ${call.name}` };
        }
      }

      return {
        type: 'function_result' as const,
        call_id: call.id,
        name: call.name,
        result: JSON.stringify(output),
      };
    });

    // Append prior model steps (preserving thought signatures and function calls) + function results
    conversationInput.push(...steps, ...resultSteps);
  }

  return {
    reply:
      finalReply ||
      'I finished checking the SmartRail backend, though I could not format a reply. Please try rephrasing your request.',
    model: 'gemini-helium',
    toolsUsed: Array.from(new Set(toolsUsed)),
    routeOptions,
    pendingBooking,
    confirmedTickets,
    bookingsList,
    errorCode,
  };
}
