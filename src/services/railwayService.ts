import {
  INITIAL_BOOKINGS,
  INITIAL_STATIONS,
  INITIAL_TRAINS,
  INITIAL_USERS,
  getRelativeDate,
} from '../data/seedData';
import {
  AdminStats,
  BookingStatus,
  ConnectingJourney,
  PassengerBooking,
  SearchQuery,
  Station,
  Train,
  TrainStatus,
  TravelClass,
  UserProfile,
} from '../types/railway';

const STORAGE_KEYS = {
  stations: 'smartrail_stations_v2_in',
  trains: 'smartrail_trains_v2_in',
  bookings: 'smartrail_bookings_v2_in',
  users: 'smartrail_users_v2_in',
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
    // Ignore storage quota issues in restricted browsers
  }
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Calculates layover wait time in minutes, handling overnight arrivals cleanly */
function computeLayoverMinutes(arrivalTime: string, nextDepartureTime: string): number {
  const arr = parseMinutes(arrivalTime);
  const dep = parseMinutes(nextDepartureTime);
  let wait = dep - arr;
  if (wait < 0) wait += 24 * 60;
  return wait;
}

function generateTenDigitPNR(): string {
  const firstDigit = 2 + Math.floor(Math.random() * 7); // 2-8 typical IR prefix
  let rest = '';
  for (let i = 0; i < 9; i++) {
    rest += String(Math.floor(Math.random() * 10));
  }
  return `${firstDigit}${rest}`;
}

function getBerthType(classType: TravelClass, seatIndex: number): string {
  if (classType === 'CC' || classType === 'EC' || classType === '2S') {
    const opts = ['WS', 'AS', 'MS'];
    return opts[seatIndex % opts.length];
  }
  const berths = ['LB', 'MB', 'UB', 'LB', 'MB', 'UB', 'SL', 'SU'];
  return berths[seatIndex % berths.length];
}

/**
 * Repository layer prepared for future Firebase Firestore / Node.js API migration.
 * Currently uses Indian Railways demonstration data stored locally.
 */
export const railwayService = {
  getStations(): Station[] {
    return loadJson<Station[]>(STORAGE_KEYS.stations, INITIAL_STATIONS);
  },

  addStation(input: Omit<Station, 'id'>): Station {
    const stations = this.getStations();
    const created: Station = {
      ...input,
      id: `st-${Date.now()}`,
      code: input.code.toUpperCase().slice(0, 5),
    };
    saveJson(STORAGE_KEYS.stations, [created, ...stations]);
    return created;
  },

  getTrains(): Train[] {
    const stored = loadJson<Train[]>(STORAGE_KEYS.trains, INITIAL_TRAINS);
    const existingIds = new Set(stored.map((t) => t.id));
    const missing = INITIAL_TRAINS.filter((t) => !existingIds.has(t.id));
    if (missing.length > 0) {
      const merged = [...stored, ...missing];
      saveJson(STORAGE_KEYS.trains, merged);
      return merged;
    }
    return stored;
  },

  replaceStationsAndTrains(stations: Station[], trains: Train[]): void {
    saveJson(STORAGE_KEYS.stations, stations);
    saveJson(STORAGE_KEYS.trains, trains);
  },

  searchTrains(query: Partial<SearchQuery>): Train[] {
    const trains = this.getTrains();
    const from = query.from?.trim().toUpperCase();
    const to = query.to?.trim().toUpperCase();

    return trains.filter((train) => {
      if (train.active === false) return false;
      if (from && train.originCode !== from) return false;
      if (to && train.destinationCode !== to) return false;
      return true;
    });
  },

  /**
   * Finds realistic connecting Indian Railway journeys with 1 or 2 interchanges.
   * Enforces valid boarding layover windows (minimum 35 min, maximum 480 min)
   * and avoids looping back through previously visited stations.
   */
  findConnectingJourneys(params: {
    from: string;
    to: string;
    minLayoverMinutes?: number;
    maxLayoverMinutes?: number;
  }): ConnectingJourney[] {
    const from = params.from.trim().toUpperCase();
    const to = params.to.trim().toUpperCase();
    if (!from || !to || from === to) return [];

    const minLayover = params.minLayoverMinutes ?? 35;
    const maxLayover = params.maxLayoverMinutes ?? 480;
    const trains = this.getTrains().filter(
      (t) => t.active !== false && t.status !== 'Maintenance'
    );
    const results: ConnectingJourney[] = [];

    // 1-interchange journeys: from -> hub -> to
    const firstLegs = trains.filter((t) => t.originCode === from && t.destinationCode !== to);
    for (const leg1 of firstLegs) {
      const hub = leg1.destinationCode;
      const secondLegs = trains.filter(
        (t) => t.originCode === hub && t.destinationCode === to
      );
      for (const leg2 of secondLegs) {
        const wait1 = computeLayoverMinutes(leg1.arrivalTime, leg2.departureTime);
        if (wait1 >= minLayover && wait1 <= maxLayover) {
          const minFare1 = Math.min(...leg1.classes.map((c) => c.fare));
          const minFare2 = Math.min(...leg2.classes.map((c) => c.fare));
          results.push({
            id: `conn-${leg1.number}-${leg2.number}`,
            legs: [leg1, leg2],
            interchanges: [
              {
                stationCode: hub,
                arrivalTime: leg1.arrivalTime,
                departureTime: leg2.departureTime,
                waitMinutes: wait1,
              },
            ],
            stopsCount: 1,
            totalDurationMinutes: leg1.durationMinutes + wait1 + leg2.durationMinutes,
            totalDistanceKm: leg1.distanceKm + leg2.distanceKm,
            minTotalFare: minFare1 + minFare2,
            boardingValidated: true,
          });
        }
      }
    }

    // 2-interchange journeys: from -> hub1 -> hub2 -> to
    if (results.length < 4) {
      for (const leg1 of firstLegs) {
        const hub1 = leg1.destinationCode;
        const midLegs = trains.filter(
          (t) =>
            t.originCode === hub1 &&
            t.destinationCode !== from &&
            t.destinationCode !== to
        );
        for (const leg2 of midLegs) {
          const wait1 = computeLayoverMinutes(leg1.arrivalTime, leg2.departureTime);
          if (wait1 < minLayover || wait1 > maxLayover) continue;
          const hub2 = leg2.destinationCode;
          const finalLegs = trains.filter(
            (t) => t.originCode === hub2 && t.destinationCode === to
          );
          for (const leg3 of finalLegs) {
            const wait2 = computeLayoverMinutes(leg2.arrivalTime, leg3.departureTime);
            if (wait2 < minLayover || wait2 > maxLayover) continue;
            const minFare1 = Math.min(...leg1.classes.map((c) => c.fare));
            const minFare2 = Math.min(...leg2.classes.map((c) => c.fare));
            const minFare3 = Math.min(...leg3.classes.map((c) => c.fare));
            results.push({
              id: `conn-${leg1.number}-${leg2.number}-${leg3.number}`,
              legs: [leg1, leg2, leg3],
              interchanges: [
                {
                  stationCode: hub1,
                  arrivalTime: leg1.arrivalTime,
                  departureTime: leg2.departureTime,
                  waitMinutes: wait1,
                },
                {
                  stationCode: hub2,
                  arrivalTime: leg2.arrivalTime,
                  departureTime: leg3.departureTime,
                  waitMinutes: wait2,
                },
              ],
              stopsCount: 2,
              totalDurationMinutes:
                leg1.durationMinutes +
                wait1 +
                leg2.durationMinutes +
                wait2 +
                leg3.durationMinutes,
              totalDistanceKm: leg1.distanceKm + leg2.distanceKm + leg3.distanceKm,
              minTotalFare: minFare1 + minFare2 + minFare3,
              boardingValidated: true,
            });
          }
        }
      }
    }

    return results
      .sort((a, b) => a.stopsCount - b.stopsCount || a.totalDurationMinutes - b.totalDurationMinutes)
      .slice(0, 6);
  },

  addTrain(input: Omit<Train, 'id'>): Train {
    const trains = this.getTrains();
    const created: Train = {
      ...input,
      id: `tr-${Date.now()}`,
    };
    saveJson(STORAGE_KEYS.trains, [created, ...trains]);
    return created;
  },

  updateTrainStatus(trainId: string, status: TrainStatus): Train[] {
    const updated = this.getTrains().map((t) =>
      t.id === trainId ? { ...t, status } : t
    );
    saveJson(STORAGE_KEYS.trains, updated);
    return updated;
  },

  getBookings(): PassengerBooking[] {
    return loadJson<PassengerBooking[]>(STORAGE_KEYS.bookings, INITIAL_BOOKINGS);
  },

  getBookingsForUser(userId: string): PassengerBooking[] {
    return this.getBookings().filter((b) => b.userId === userId);
  },

  findByPNR(pnr: string): PassengerBooking | undefined {
    const cleaned = pnr.replace(/\s+/g, '');
    return this.getBookings().find((b) => b.pnr === cleaned);
  },

  createBooking(params: {
    train: Train;
    classType: TravelClass;
    passengers: number;
    journeyDate: string;
    user: UserProfile;
    quota?: 'GN' | 'TQ' | 'LD' | 'SS';
  }): PassengerBooking {
    const cls =
      params.train.classes.find((c) => c.classType === params.classType) ||
      params.train.classes[0];
    const pnrNumber = generateTenDigitPNR();
    const seatBase = 1 + Math.floor(Math.random() * 48);
    const seats = Array.from({ length: params.passengers }, (_, i) => {
      const berth = getBerthType(cls.classType, seatBase + i);
      return `${seatBase + i} (${berth})`;
    }).join(', ');

    const bookingStatus: BookingStatus =
      cls.availabilityCategory === 'WL'
        ? 'Waitlisted'
        : cls.availabilityCategory === 'RAC'
        ? 'RAC'
        : 'Confirmed';

    const booking: PassengerBooking = {
      id: `bk-${Date.now()}`,
      pnr: pnrNumber,
      userId: params.user.id,
      passengerName: params.user.fullName,
      passengerEmail: params.user.email,
      trainId: params.train.id,
      trainNumber: params.train.number,
      trainName: params.train.name,
      originCode: params.train.originCode,
      destinationCode: params.train.destinationCode,
      journeyDate: params.journeyDate || getRelativeDate(2),
      departureTime: params.train.departureTime,
      arrivalTime: params.train.arrivalTime,
      classType: cls.classType,
      passengers: params.passengers,
      coach: cls.coachPrefix,
      seats,
      quota: params.quota || 'GN',
      totalFare: cls.fare * params.passengers,
      status: bookingStatus,
      bookedAt: getRelativeDate(0),
      platform: `Platform ${1 + Math.floor(Math.random() * 12)}`,
    };

    const existing = this.getBookings();
    saveJson(STORAGE_KEYS.bookings, [booking, ...existing]);

    // Decrement available seat count locally when AVL
    if (cls.availabilityCategory === 'AVL') {
      const trains = this.getTrains().map((t) => {
        if (t.id !== params.train.id) return t;
        return {
          ...t,
          classes: t.classes.map((c) => {
            if (c.classType !== cls.classType) return c;
            const left = Math.max(0, c.availableSeats - params.passengers);
            return {
              ...c,
              availableSeats: left,
              availabilityLabel: left > 0 ? `AVL ${left}` : 'RAC 1',
              availabilityCategory: left > 0 ? 'AVL' : 'RAC',
            };
          }),
        };
      });
      saveJson(STORAGE_KEYS.trains, trains);
    }

    return booking;
  },

  updateBookingStatus(bookingId: string, status: BookingStatus): PassengerBooking[] {
    const updated = this.getBookings().map((b) =>
      b.id === bookingId ? { ...b, status } : b
    );
    saveJson(STORAGE_KEYS.bookings, updated);
    return updated;
  },

  upsertBookings(incomingBookings: PassengerBooking[]): PassengerBooking[] {
    const existing = this.getBookings();
    const map = new Map<string, PassengerBooking>();
    for (const b of incomingBookings) {
      map.set(b.pnr, b);
    }
    for (const b of existing) {
      if (!map.has(b.pnr)) {
        map.set(b.pnr, b);
      }
    }
    const merged = Array.from(map.values());
    saveJson(STORAGE_KEYS.bookings, merged);
    return merged;
  },

  getUsers(): UserProfile[] {
    return loadJson<UserProfile[]>(STORAGE_KEYS.users, INITIAL_USERS);
  },

  getAdminStats(): AdminStats {
    const trains = this.getTrains();
    const stations = this.getStations();
    const bookings = this.getBookings();
    const users = this.getUsers();

    const activeTrains = trains.filter((t) => t.status === 'On Schedule').length;
    const confirmedBookings = bookings.filter((b) => b.status === 'Confirmed').length;
    const totalRevenue = bookings
      .filter((b) => b.status !== 'Cancelled')
      .reduce((sum, b) => sum + b.totalFare, 0);
    const passengerCount = users.filter((u) => u.role === 'passenger').length;

    return {
      totalTrains: trains.length,
      activeTrains,
      totalStations: stations.length,
      totalBookings: bookings.length,
      confirmedBookings,
      registeredPassengers: 4820 + passengerCount,
      totalRevenue,
      averageOccupancy: 86,
    };
  },

  getStationLabel(code: string): string {
    const found = this.getStations().find((s) => s.code === code);
    return found ? `${found.name} (${found.code})` : code;
  },

  getStationCity(code: string): string {
    const found = this.getStations().find((s) => s.code === code);
    return found ? found.city : code;
  },

  /** Matches a free-text query against official Indian station names or codes */
  resolveStationCode(input: string): string | null {
    const q = input.trim().toLowerCase();
    if (!q) return null;
    const stations = this.getStations();
    const exactCode = stations.find((s) => s.code.toLowerCase() === q);
    if (exactCode) return exactCode.code;
    const byName = stations.find(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        q.includes(s.code.toLowerCase())
    );
    return byName ? byName.code : null;
  },
};
