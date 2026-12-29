/**
 * Architecture integration configuration for SmartRail 2.0.
 *
 * Phase 1 (current): Operates with local frontend state and realistic railway data.
 * Subsequent stages connect these endpoints without changing UI components:
 *   - Node.js / Express API backend (`/api/*`)
 *   - Firebase Authentication & Firestore persistence
 *   - Google Gemini API server-side proxy for the Journey Assistant
 */

export const INTEGRATION_CONFIG = {
  mode: 'frontend-foundation' as const,
  api: {
    baseUrl: import.meta.env.VITE_API_BASE_URL || '/api',
    trains: '/api/trains',
    stations: '/api/stations',
    bookings: '/api/bookings',
    pnrLookup: '/api/pnr',
    assistantChat: '/api/assistant/chat',
  },
  firebase: {
    enabled: false,
    collections: {
      users: 'users',
      stations: 'stations',
      trains: 'trains',
      schedules: 'schedules',
      bookings: 'bookings',
    },
  },
  gemini: {
    enabled: false,
    endpoint: '/api/assistant/chat',
  },
};

export const SMARTRAIL_IMAGES = {
  heroTrain: '/src/assets/images/indian_station_platform_hero_1798520269177.jpg',
  stationInterior: '/src/assets/images/indian_junction_platform_view_1798520268505.jpg',
  coastalExpress: '/src/assets/images/india_konkan_route_1798519515624.jpg',
  premiumCabin: '/src/assets/images/india_vande_bharat_hero_1798519515776.jpg',
};
