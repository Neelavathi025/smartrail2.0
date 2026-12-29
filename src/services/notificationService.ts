import {
  AlertThreshold,
  LiveTrackingSnapshot,
  NotificationPreference,
  TriggeredStopAlert,
} from './trackingEngine';

const PREFS_KEY = 'smartrail_notif_prefs_v2_in';
const ALERTS_KEY = 'smartrail_triggered_alerts_v2_in';

/**
 * Firestore & FCM Integration Contract (prepared for Stage 2):
 *   - Firestore collection: `notificationPreferences/{userId}_{bookingId}`
 *   - Firestore collection: `journeyAlerts/{dedupeKey}` (enforces idempotent writes)
 *   - Cloud Function scheduler: evaluates active trains every 60s and dispatches FCM push messages
 */
export const NOTIFICATION_INFRASTRUCTURE_SCHEMA = {
  firestoreCollections: {
    journeyStates: 'journeyTrackingStates',
    preferences: 'notificationPreferences',
    alertLedger: 'notificationEvents',
    pushTokens: 'fcmDeviceTokens',
  },
  fcmEnabled: false,
  cloudFunctionEndpoint: '/api/notifications/evaluate',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildAlertDedupeKey(bookingId: string, threshold: AlertThreshold): string {
  return `${bookingId}::stop_alert_${threshold}`;
}

export function getDefaultNotificationPreference(bookingId: string): NotificationPreference {
  return {
    bookingId,
    enabled: true,
    alerts: {
      '60': true,
      '30': true,
      '10': true,
      arrived: true,
    },
    pushPrepared: true,
    soundEnabled: false,
    updatedAt: new Date().toISOString(),
  };
}

export const notificationService = {
  getPreferencesMap(): Record<string, NotificationPreference> {
    return loadJson<Record<string, NotificationPreference>>(PREFS_KEY, {});
  },

  getPreference(bookingId: string): NotificationPreference {
    const map = this.getPreferencesMap();
    return map[bookingId] || getDefaultNotificationPreference(bookingId);
  },

  savePreference(pref: NotificationPreference): NotificationPreference {
    const map = this.getPreferencesMap();
    const updated: NotificationPreference = {
      ...pref,
      updatedAt: new Date().toISOString(),
    };
    saveJson(PREFS_KEY, { ...map, [pref.bookingId]: updated });
    return updated;
  },

  getAlerts(bookingId?: string): TriggeredStopAlert[] {
    const all = loadJson<TriggeredStopAlert[]>(ALERTS_KEY, []);
    if (!bookingId) return all;
    return all.filter((a) => a.bookingId === bookingId);
  },

  clearAlertsForBooking(bookingId: string): void {
    const remaining = loadJson<TriggeredStopAlert[]>(ALERTS_KEY, []).filter(
      (a) => a.bookingId !== bookingId
    );
    saveJson(ALERTS_KEY, remaining);
  },

  markAlertRead(alertId: string): TriggeredStopAlert[] {
    const updated = loadJson<TriggeredStopAlert[]>(ALERTS_KEY, []).map((a) =>
      a.id === alertId ? { ...a, read: true } : a
    );
    saveJson(ALERTS_KEY, updated);
    return updated;
  },

  evaluateThresholds(params: {
    bookingId: string;
    pnr: string;
    snapshot: LiveTrackingSnapshot;
    preference: NotificationPreference;
  }): { created: TriggeredStopAlert[]; allForBooking: TriggeredStopAlert[] } {
    const all = loadJson<TriggeredStopAlert[]>(ALERTS_KEY, []);
    if (!params.preference.enabled || !params.snapshot.available || !params.snapshot.destination) {
      return {
        created: [],
        allForBooking: all.filter((a) => a.bookingId === params.bookingId),
      };
    }

    const existingKeys = new Set(all.map((a) => a.dedupeKey));
    const rem = params.snapshot.remainingMinutes;
    const dest = params.snapshot.destination;
    const created: TriggeredStopAlert[] = [];

    const checks: { threshold: AlertThreshold; match: boolean; title: string; message: string }[] = [
      {
        threshold: '60',
        match: rem <= 60 && rem > 30,
        title: `60 minutes to ${dest.city} (${dest.code})`,
        message: `Train ${params.snapshot.trainNumber} (${params.snapshot.trainName}) is estimated to reach ${dest.name} at ${params.snapshot.estimatedArrivalTime} IST.`,
      },
      {
        threshold: '30',
        match: rem <= 30 && rem > 10,
        title: `30 minutes to ${dest.city} (${dest.code})`,
        message: `Prepare luggage for ${dest.platform}. Remaining distance: ${params.snapshot.remainingDistanceKm} km.`,
      },
      {
        threshold: '10',
        match: rem <= 10 && rem > 0,
        title: `10 minutes to ${dest.city} (${dest.code})`,
        message: `Approaching ${dest.name} (${dest.code}), expected on ${dest.platform}.`,
      },
      {
        threshold: 'arrived',
        match: rem <= 0 || params.snapshot.delayStatus === 'Arrived',
        title: `Arrived at ${dest.city} (${dest.code})`,
        message: `Train ${params.snapshot.trainNumber} has arrived at ${dest.name} (${dest.code}), ${dest.platform}.`,
      },
    ];

    for (const check of checks) {
      if (!params.preference.alerts[check.threshold]) continue;
      const dedupeKey = buildAlertDedupeKey(params.bookingId, check.threshold);
      if (check.match && !existingKeys.has(dedupeKey)) {
        const entry: TriggeredStopAlert = {
          id: `alert-${Date.now()}-${check.threshold}`,
          dedupeKey,
          bookingId: params.bookingId,
          pnr: params.pnr,
          trainNumber: params.snapshot.trainNumber,
          threshold: check.threshold,
          title: check.title,
          message: check.message,
          triggeredAt: new Date().toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }),
          read: false,
        };
        created.push(entry);
        existingKeys.add(dedupeKey);
      }
    }

    if (created.length > 0) {
      const merged = [...created, ...all];
      saveJson(ALERTS_KEY, merged);
      return {
        created,
        allForBooking: merged.filter((a) => a.bookingId === params.bookingId),
      };
    }

    return {
      created: [],
      allForBooking: all.filter((a) => a.bookingId === params.bookingId),
    };
  },
};
