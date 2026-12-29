import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  computeTrackingSnapshot,
  LiveTrackingSnapshot,
} from './src/services/trackingEngine.ts';
import { getRouteSequenceForTrain } from './src/data/routeSequences.ts';
import {
  ActiveTrackRecord,
  VerifiedSessionUser,
  adminCreateStation,
  adminCreateTrain,
  adminDeleteStation,
  adminDeleteTrain,
  adminGetAllCancellations,
  adminGetAuditLogs,
  adminGetBookings,
  adminGetPassengers,
  adminUpdateBookingStatus,
  adminUpdateCoachInventory,
  adminUpdateSchedule,
  adminUpdateStation,
  adminUpdateTrain,
  calculateCancellationEstimate,
  cancelBookingAuthoritative,
  createAuthoritativeBooking,
  executeConfirmedBooking,
  getAdminOverviewStats,
  getAllBookingsForUser,
  getBookingByIdForUser,
  getCancellationsForUser,
  getPublicSchedules,
  getPublicStations,
  getPublicTrains,
  issueSessionToken,
  lookupPnrAuthoritative,
  syncClientState,
  trackingRegistry,
  verifySessionToken,
} from './server/railwayStore.ts';
import type { BookingStatus, RescueScenarioId } from './src/types/railway.ts';
import { AgentHistoryTurn, runBookingAgent } from './server/bookingAgent.ts';
import {
  VALID_RESCUE_SCENARIOS,
  buildRescueBookingSummary,
  evaluateJourneyRescue,
  getStationTransferRequirements,
  isLiveDelayProviderConfigured,
  setStationTransferRequirement,
} from './server/journeyRescueEngine.ts';
import {
  acknowledgeBookingAlert,
  buildBookingTrackingRecord,
  buildBookingTrackingSummary,
  evaluateAndPersistSmartAlerts,
  getAlertPreferences,
  getAlertsForBooking,
  isValidDemoStage,
  resetAlertsForBooking,
  saveAlertPreferences,
  setBookingDemoStage,
} from './server/liveTrackingStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

// --- Authentication & Session Sync ---

app.post('/api/auth/session', (req: Request, res: Response) => {
  const { id, email, fullName } = req.body || {};
  if (!id || !email || !fullName || typeof email !== 'string' || !email.includes('@')) {
    res.status(400).json({ error: 'Valid user id, fullName, and email are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const role = normalizedEmail === 'admin@smartrail.in' ? 'admin' : 'passenger';
  const token = issueSessionToken({
    id: String(id),
    email: normalizedEmail,
    fullName: String(fullName),
    role,
  });

  syncClientState({
    user: { id: String(id), email: normalizedEmail, fullName: String(fullName), role },
  });

  res.json({ token, role });
});

app.get('/api/stations', (_req: Request, res: Response) => {
  res.json({ stations: getPublicStations() });
});

app.get('/api/trains', (_req: Request, res: Response) => {
  res.json({ trains: getPublicTrains() });
});

app.get('/api/schedules', (_req: Request, res: Response) => {
  res.json({ schedules: getPublicSchedules() });
});

// --- Admin RBAC Guard & Operations API ---

function requireAdmin(req: Request, res: Response): VerifiedSessionUser | null {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Authentication required to access the Admin Control Room.',
    });
    return null;
  }
  if (verifiedUser.role !== 'admin') {
    res.status(403).json({
      ok: false,
      errorCode: 'ADMIN_REQUIRED',
      error: 'Administrator access is required for this endpoint.',
    });
    return null;
  }
  return verifiedUser;
}

app.get('/api/admin/overview', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  res.json({ ok: true, overview: getAdminOverviewStats() });
});

app.get('/api/admin/trains', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  res.json({ ok: true, trains: getPublicTrains() });
});

app.post('/api/admin/trains', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const result = adminCreateTrain(admin, (req.body || {}) as Record<string, unknown>);
  if (!result.ok) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  res.status(result.status).json({ ok: true, train: result.train });
});

app.put('/api/admin/trains/:id', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const result = adminUpdateTrain(
    admin,
    String(req.params.id || ''),
    (req.body || {}) as Record<string, unknown>
  );
  if (!result.ok) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  res.status(result.status).json({ ok: true, train: result.train });
});

app.delete('/api/admin/trains/:id', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const result = adminDeleteTrain(admin, String(req.params.id || ''));
  if (!result.ok) {
    res.status(result.status).json({
      ok: false,
      errorCode: result.errorCode,
      error: result.error,
    });
    return;
  }
  res.status(result.status).json({ ok: true });
});

app.put('/api/admin/trains/:id/coaches', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const result = adminUpdateCoachInventory(
    admin,
    String(req.params.id || ''),
    req.body?.classes
  );
  if (!result.ok) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  res.status(result.status).json({ ok: true, train: result.train });
});

app.get('/api/admin/stations', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  res.json({ ok: true, stations: getPublicStations() });
});

app.post('/api/admin/stations', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const result = adminCreateStation(admin, (req.body || {}) as Record<string, unknown>);
  if (!result.ok) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  res.status(result.status).json({ ok: true, station: result.station });
});

app.put('/api/admin/stations/:id', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const result = adminUpdateStation(
    admin,
    String(req.params.id || ''),
    (req.body || {}) as Record<string, unknown>
  );
  if (!result.ok) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  res.status(result.status).json({ ok: true, station: result.station });
});

app.delete('/api/admin/stations/:id', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const result = adminDeleteStation(admin, String(req.params.id || ''));
  if (!result.ok) {
    res.status(result.status).json({
      ok: false,
      errorCode: result.errorCode,
      error: result.error,
    });
    return;
  }
  res.status(result.status).json({ ok: true });
});

app.get('/api/admin/schedules', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  res.json({ ok: true, schedules: getPublicSchedules() });
});

app.put('/api/admin/schedules/:trainNumber', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const result = adminUpdateSchedule(
    admin,
    String(req.params.trainNumber || ''),
    (req.body || {}) as Record<string, unknown>
  );
  if (!result.ok) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  res.status(result.status).json({ ok: true, schedule: result.schedule, train: result.train });
});

app.get('/api/admin/passengers', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  res.json({ ok: true, passengers: adminGetPassengers(search) });
});

app.get('/api/admin/bookings', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const statusParam = typeof req.query.status === 'string' ? req.query.status : 'All';
  res.json({
    ok: true,
    bookings: adminGetBookings({ search, status: statusParam as BookingStatus | 'All' }),
  });
});

app.put('/api/admin/bookings/:id/status', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const result = adminUpdateBookingStatus(
    admin,
    String(req.params.id || ''),
    req.body?.status
  );
  if (!result.ok) {
    res.status(result.status).json({ ok: false, error: result.error });
    return;
  }
  res.status(result.status).json({ ok: true, booking: result.booking });
});

app.get('/api/admin/cancellations', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  res.json({ ok: true, cancellations: adminGetAllCancellations() });
});

app.get('/api/admin/audit-logs', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  res.json({ ok: true, logs: adminGetAuditLogs() });
});

app.post('/api/bookings/sync', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  const { bookings } = req.body || {};
  if (!Array.isArray(bookings)) {
    res.status(400).json({ error: 'bookings array is required.' });
    return;
  }

  // Only allow syncing bookings belonging to verified session user (or public seed sync if signed in)
  if (!verifiedUser) {
    res.status(401).json({ error: 'Authentication required to sync bookings.' });
    return;
  }

  const safeBookings =
    verifiedUser.role === 'admin'
      ? bookings
      : bookings.filter(
          (b) =>
            b &&
            (b.userId === verifiedUser.id ||
              String(b.passengerEmail || '').toLowerCase() === verifiedUser.email.toLowerCase())
        );

  syncClientState({ bookings: safeBookings, user: verifiedUser });
  res.json({ ok: true, count: getAllBookingsForUser(verifiedUser).length });
});

app.get('/api/bookings/mine', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  res.json({ bookings: getAllBookingsForUser(verifiedUser) });
});

app.get('/api/bookings/cancellations/mine', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  res.json({ cancellations: getCancellationsForUser(verifiedUser) });
});

app.post('/api/bookings', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in before creating a railway booking.',
    });
    return;
  }

  const { legs, journeyDate, passengersCount, quota, boardingStationCode, passengerDetails } =
    req.body || {};

  if (!Array.isArray(legs) || legs.length === 0) {
    res.status(400).json({
      ok: false,
      errorCode: 'INVALID_LEGS',
      error: 'At least one valid train leg is required to book.',
    });
    return;
  }

  const result = createAuthoritativeBooking({
    verifiedUser,
    legs,
    journeyDate: typeof journeyDate === 'string' ? journeyDate : '',
    passengersCount: Number(passengersCount) || 1,
    quota: typeof quota === 'string' ? (quota as 'GN' | 'TQ' | 'LD' | 'SS') : 'GN',
    boardingStationCode: typeof boardingStationCode === 'string' ? boardingStationCode : undefined,
    passengerDetails: Array.isArray(passengerDetails) ? passengerDetails : undefined,
  });

  if (!result.ok) {
    const status =
      result.errorCode === 'DUPLICATE_BOOKING'
        ? 409
        : result.errorCode === 'TRAIN_NOT_FOUND'
        ? 404
        : 400;
    res.status(status).json(result);
    return;
  }

  res.status(201).json(result);
});

app.get('/api/bookings/pnr/:pnr', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in to look up your PNR status from the database.',
    });
    return;
  }

  const result = lookupPnrAuthoritative(String(req.params.pnr || ''), verifiedUser);
  if (!result.ok) {
    const status =
      result.errorCode === 'FORBIDDEN'
        ? 403
        : result.errorCode === 'NOT_FOUND'
        ? 404
        : 400;
    res.status(status).json(result);
    return;
  }

  res.json(result);
});

app.get('/api/bookings/:id/cancellation-preview', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in to view cancellation estimates.',
    });
    return;
  }

  const found = getBookingByIdForUser(String(req.params.id || ''), verifiedUser);
  if (!found.ok || !found.booking) {
    const status = found.errorCode === 'FORBIDDEN' ? 403 : 404;
    res.status(status).json(found);
    return;
  }

  res.json({
    ok: true,
    booking: found.booking,
    estimate: calculateCancellationEstimate(found.booking),
  });
});

app.post('/api/bookings/:id/cancel', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in before cancelling a booking.',
    });
    return;
  }

  const { confirmed, reason } = req.body || {};
  const result = cancelBookingAuthoritative({
    bookingIdOrPnr: String(req.params.id || ''),
    verifiedUser,
    reason: typeof reason === 'string' ? reason : undefined,
    confirmed: confirmed === true,
  });

  if (!result.ok) {
    const status =
      result.errorCode === 'FORBIDDEN'
        ? 403
        : result.errorCode === 'NOT_FOUND'
        ? 404
        : result.errorCode === 'ALREADY_CANCELLED'
        ? 409
        : 400;
    res.status(status).json(result);
    return;
  }

  res.json(result);
});

app.post('/api/bookings/confirm-agent', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in before confirming your booking.',
    });
    return;
  }

  const { confirmationToken, confirmed } = req.body || {};
  if (!confirmationToken || typeof confirmationToken !== 'string') {
    res.status(400).json({ ok: false, error: 'Missing confirmationToken.' });
    return;
  }
  if (confirmed !== true) {
    res.status(400).json({
      ok: false,
      errorCode: 'CONFIRMATION_REQUIRED',
      error: 'Explicit passenger confirmation is required to complete booking.',
    });
    return;
  }

  const result = executeConfirmedBooking(confirmationToken.trim(), verifiedUser);
  if (!result.ok) {
    const status =
      result.errorCode === 'AUTH_REQUIRED'
        ? 401
        : result.errorCode === 'FORBIDDEN'
        ? 403
        : result.errorCode === 'DUPLICATE_BOOKING'
        ? 409
        : 400;
    res.status(status).json(result);
    return;
  }

  res.json(result);
});

// --- Live Journey Tracking (Simulated Demonstration Mode) ---

app.post('/api/tracking/sync', (req: Request, res: Response) => {
  const { bookingId, pnr, trainNumber, trainName, departureTime, elapsedMinutes, delayMinutes } =
    req.body || {};

  if (!trainNumber || typeof trainNumber !== 'string') {
    res.status(400).json({ error: 'Missing trainNumber.' });
    return;
  }

  const key = trainNumber.toUpperCase();
  const existing = trackingRegistry.get(key);
  const record: ActiveTrackRecord = {
    bookingId: typeof bookingId === 'string' ? bookingId : existing?.bookingId,
    pnr: typeof pnr === 'string' ? pnr : existing?.pnr,
    trainNumber: key,
    trainName: typeof trainName === 'string' ? trainName : existing?.trainName || key,
    departureTime:
      typeof departureTime === 'string' ? departureTime : existing?.departureTime || '06:00',
    elapsedMinutes:
      typeof elapsedMinutes === 'number' && Number.isFinite(elapsedMinutes)
        ? elapsedMinutes
        : existing?.elapsedMinutes || 0,
    delayMinutes:
      typeof delayMinutes === 'number' && Number.isFinite(delayMinutes)
        ? Math.max(0, Math.min(360, delayMinutes))
        : existing?.delayMinutes || 0,
    updatedAt: new Date().toISOString(),
  };

  trackingRegistry.set(key, record);
  res.json(computeTrackingSnapshot(record));
});

app.get('/api/tracking/:trainNumber', (req: Request, res: Response) => {
  const key = String(req.params.trainNumber || '').toUpperCase();
  const record = trackingRegistry.get(key);

  if (!record) {
    const seq = getRouteSequenceForTrain(key);
    if (!seq) {
      res.status(404).json({
        available: false,
        dataSource: 'simulated',
        trainNumber: key,
        error: `No tracking feed found for train ${key}.`,
      });
      return;
    }

    res.json(
      computeTrackingSnapshot({
        trainNumber: key,
        trainName: seq.corridorName,
        departureTime: '06:00',
        elapsedMinutes: Math.round(seq.totalDurationMinutes * 0.42),
        delayMinutes: 0,
      })
    );
    return;
  }

  res.json(computeTrackingSnapshot(record));
});

app.post('/api/notifications/evaluate', (req: Request, res: Response) => {
  const { bookingId, trainNumber, thresholds } = req.body || {};
  if (!bookingId || !trainNumber) {
    res.status(400).json({ error: 'bookingId and trainNumber are required.' });
    return;
  }

  const key = String(trainNumber).toUpperCase();
  const record = trackingRegistry.get(key);
  if (!record) {
    res.status(404).json({
      evaluated: false,
      reason: 'Tracking telemetry unavailable for this train.',
    });
    return;
  }

  const snapshot = computeTrackingSnapshot(record);
  const activeThresholds = Array.isArray(thresholds) ? thresholds : ['60', '30', '10', 'arrived'];

  const matchingThresholds = activeThresholds.filter((t) => {
    if (t === '60') return snapshot.remainingMinutes <= 60 && snapshot.remainingMinutes > 30;
    if (t === '30') return snapshot.remainingMinutes <= 30 && snapshot.remainingMinutes > 10;
    if (t === '10') return snapshot.remainingMinutes <= 10 && snapshot.remainingMinutes > 0;
    if (t === 'arrived') return snapshot.remainingMinutes <= 0;
    return false;
  });

  res.json({
    evaluated: true,
    channel: 'fcm-prepared',
    dataSource: snapshot.dataSource,
    remainingMinutes: snapshot.remainingMinutes,
    matchingThresholds,
    dedupeKeys: matchingThresholds.map((t) => `${bookingId}::stop_alert_${t}`),
  });
});

// --- Authenticated Live Journey Tracking & Smart Stop Alerts (Demonstration Mode) ---

app.get('/api/live-tracking/bookings', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in to access tracking for your bookings.',
    });
    return;
  }

  const summaries = getAllBookingsForUser(verifiedUser).map(buildBookingTrackingSummary);
  res.json({
    ok: true,
    dataSource: 'demonstration',
    liveProviderConnected: false,
    bookings: summaries,
  });
});

app.get('/api/live-tracking/bookings/:bookingId', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in to view live journey tracking.',
    });
    return;
  }

  const bookingId = String(req.params.bookingId || '');
  const found = getBookingByIdForUser(bookingId, verifiedUser);
  if (!found.ok || !found.booking) {
    const status = found.errorCode === 'FORBIDDEN' ? 403 : 404;
    res.status(status).json({
      ok: false,
      errorCode: found.errorCode,
      error: found.error,
    });
    return;
  }

  const evaluated = evaluateAndPersistSmartAlerts(found.booking, verifiedUser.id);
  res.json({
    ok: true,
    tracking: evaluated.record,
    createdAlerts: evaluated.created,
  });
});

app.post('/api/live-tracking/bookings/:bookingId/stage', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in to update the demonstration journey stage.',
    });
    return;
  }

  const bookingId = String(req.params.bookingId || '');
  const found = getBookingByIdForUser(bookingId, verifiedUser);
  if (!found.ok || !found.booking) {
    const status = found.errorCode === 'FORBIDDEN' ? 403 : 404;
    res.status(status).json({
      ok: false,
      errorCode: found.errorCode,
      error: found.error,
    });
    return;
  }

  if (found.booking.status === 'Cancelled' || found.booking.status === 'Completed') {
    res.status(400).json({
      ok: false,
      errorCode: 'INELIGIBLE',
      error: `Cannot change tracking stage for a ${found.booking.status.toLowerCase()} booking.`,
    });
    return;
  }

  const stage = req.body?.stage;
  if (!isValidDemoStage(stage)) {
    res.status(400).json({
      ok: false,
      errorCode: 'INVALID_STAGE',
      error: 'Invalid predefined demonstration journey stage.',
    });
    return;
  }

  setBookingDemoStage(found.booking.id, stage);
  const evaluated = evaluateAndPersistSmartAlerts(found.booking, verifiedUser.id);
  res.json({
    ok: true,
    tracking: evaluated.record,
    createdAlerts: evaluated.created,
  });
});

app.get('/api/live-tracking/bookings/:bookingId/alerts', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({ ok: false, errorCode: 'AUTH_REQUIRED', error: 'Sign in required.' });
    return;
  }
  const found = getBookingByIdForUser(String(req.params.bookingId || ''), verifiedUser);
  if (!found.ok || !found.booking) {
    const status = found.errorCode === 'FORBIDDEN' ? 403 : 404;
    res.status(status).json({ ok: false, errorCode: found.errorCode, error: found.error });
    return;
  }
  res.json({
    ok: true,
    preferences: getAlertPreferences(found.booking.id),
    alerts: getAlertsForBooking(found.booking.id),
  });
});

app.put(
  '/api/live-tracking/bookings/:bookingId/alerts/preferences',
  (req: Request, res: Response) => {
    const verifiedUser = verifySessionToken(req);
    if (!verifiedUser) {
      res.status(401).json({ ok: false, errorCode: 'AUTH_REQUIRED', error: 'Sign in required.' });
      return;
    }
    const found = getBookingByIdForUser(String(req.params.bookingId || ''), verifiedUser);
    if (!found.ok || !found.booking) {
      const status = found.errorCode === 'FORBIDDEN' ? 403 : 404;
      res.status(status).json({ ok: false, errorCode: found.errorCode, error: found.error });
      return;
    }
    const preferences = saveAlertPreferences(found.booking.id, req.body || {});
    const evaluated = evaluateAndPersistSmartAlerts(found.booking, verifiedUser.id);
    res.json({
      ok: true,
      preferences,
      alerts: evaluated.alerts,
      createdAlerts: evaluated.created,
    });
  }
);

app.post(
  '/api/live-tracking/bookings/:bookingId/alerts/evaluate',
  (req: Request, res: Response) => {
    const verifiedUser = verifySessionToken(req);
    if (!verifiedUser) {
      res.status(401).json({ ok: false, errorCode: 'AUTH_REQUIRED', error: 'Sign in required.' });
      return;
    }
    const found = getBookingByIdForUser(String(req.params.bookingId || ''), verifiedUser);
    if (!found.ok || !found.booking) {
      const status = found.errorCode === 'FORBIDDEN' ? 403 : 404;
      res.status(status).json({ ok: false, errorCode: found.errorCode, error: found.error });
      return;
    }
    const evaluated = evaluateAndPersistSmartAlerts(found.booking, verifiedUser.id);
    res.json({
      ok: true,
      createdAlerts: evaluated.created,
      alerts: evaluated.alerts,
      tracking: buildBookingTrackingRecord(found.booking),
    });
  }
);

app.post(
  '/api/live-tracking/bookings/:bookingId/alerts/:alertId/acknowledge',
  (req: Request, res: Response) => {
    const verifiedUser = verifySessionToken(req);
    if (!verifiedUser) {
      res.status(401).json({ ok: false, errorCode: 'AUTH_REQUIRED', error: 'Sign in required.' });
      return;
    }
    const found = getBookingByIdForUser(String(req.params.bookingId || ''), verifiedUser);
    if (!found.ok || !found.booking) {
      const status = found.errorCode === 'FORBIDDEN' ? 403 : 404;
      res.status(status).json({ ok: false, errorCode: found.errorCode, error: found.error });
      return;
    }
    const alerts = acknowledgeBookingAlert(found.booking.id, String(req.params.alertId || ''));
    res.json({ ok: true, alerts });
  }
);

app.post('/api/live-tracking/bookings/:bookingId/alerts/reset', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({ ok: false, errorCode: 'AUTH_REQUIRED', error: 'Sign in required.' });
    return;
  }
  const found = getBookingByIdForUser(String(req.params.bookingId || ''), verifiedUser);
  if (!found.ok || !found.booking) {
    const status = found.errorCode === 'FORBIDDEN' ? 403 : 404;
    res.status(status).json({ ok: false, errorCode: found.errorCode, error: found.error });
    return;
  }
  resetAlertsForBooking(found.booking.id);
  res.json({ ok: true, alerts: [] });
});

// --- Step 12A: Journey Rescue Engine ---

app.get('/api/journey-rescue/transfer-requirements', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    requirements: getStationTransferRequirements(undefined, getPublicStations()),
  });
});

app.put('/api/journey-rescue/transfer-requirements/:stationCode', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const result = setStationTransferRequirement(
    String(req.params.stationCode || ''),
    req.body?.minTransferMinutes
  );
  if (!result.ok) {
    res.status(400).json({ ok: false, error: result.error });
    return;
  }
  res.json({ ok: true, requirement: result.requirement });
});

app.get('/api/journey-rescue/bookings', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in to monitor your active journeys with Journey Rescue.',
    });
    return;
  }

  const stations = getPublicStations();
  const activeBookings = getAllBookingsForUser(verifiedUser).filter(
    (b) => b.status !== 'Cancelled' && b.status !== 'Completed'
  );
  const summaries = activeBookings
    .map((b) => buildRescueBookingSummary(b, stations))
    .sort((a, b) => {
      if (a.journeyType !== b.journeyType) {
        return a.journeyType === 'connecting' ? -1 : 1;
      }
      return (a.journeyDate || '').localeCompare(b.journeyDate || '');
    });

  res.json({
    ok: true,
    liveProviderConfigured: isLiveDelayProviderConfigured(),
    mode: isLiveDelayProviderConfigured() ? 'verified_live' : 'demonstration',
    bookings: summaries,
  });
});

app.get('/api/journey-rescue/bookings/:bookingId', (req: Request, res: Response) => {
  const verifiedUser = verifySessionToken(req);
  if (!verifiedUser) {
    res.status(401).json({
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Please sign in to analyse your connecting journey.',
    });
    return;
  }

  const found = getBookingByIdForUser(String(req.params.bookingId || ''), verifiedUser);
  if (!found.ok || !found.booking) {
    const status = found.errorCode === 'FORBIDDEN' ? 403 : 404;
    res.status(status).json({
      ok: false,
      errorCode: found.errorCode,
      error: found.error,
    });
    return;
  }

  const modeParam = req.query.mode === 'live' ? 'live' : 'demo';
  const scenarioParam =
    typeof req.query.scenario === 'string' &&
    VALID_RESCUE_SCENARIOS.has(req.query.scenario as RescueScenarioId)
      ? (req.query.scenario as RescueScenarioId)
      : 'booking_default';

  const evaluation = evaluateJourneyRescue(found.booking, {
    mode: modeParam,
    scenario: scenarioParam,
    stations: getPublicStations(),
  });

  res.json({ ok: true, evaluation });
});

// --- Gemini AI Railway Booking Agent ---

const geminiApiKey = process.env.GEMINI_API_KEY;
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

app.post('/api/assistant/chat', async (req: Request, res: Response) => {
  const { message, history, trackingSnapshot, pendingConfirmationToken } = req.body || {};

  if (!message || typeof message !== 'string' || message.trim().length === 0) {
    res.status(400).json({ error: 'A non-empty message string is required.' });
    return;
  }

  if (!ai) {
    res.status(503).json({
      error:
        'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable the AI booking agent.',
    });
    return;
  }

  const verifiedUser = verifySessionToken(req);

  const safeHistory: AgentHistoryTurn[] = Array.isArray(history)
    ? history
        .filter(
          (item): item is AgentHistoryTurn =>
            Boolean(item) &&
            (item.role === 'user' || item.role === 'assistant') &&
            typeof item.content === 'string'
        )
        .slice(-12)
    : [];

  try {
    const result = await runBookingAgent(ai, {
      message: message.trim().slice(0, 1500),
      history: safeHistory,
      verifiedUser,
      activeTrackingSnapshot: trackingSnapshot
        ? (trackingSnapshot as LiveTrackingSnapshot)
        : null,
      pendingConfirmationToken:
        typeof pendingConfirmationToken === 'string' ? pendingConfirmationToken : null,
    });

    res.json(result);
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : 'Assistant request failed.';
    res.status(502).json({
      error: errorMessage,
    });
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`SmartRail 2.0 Indian Railways server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SmartRail 2.0 server:', err);
  process.exit(1);
});
