import { useCallback, useEffect, useState } from 'react';
import { getRelativeDate } from './data/seedData';
import { syncBookingsWithServer } from './services/assistantService';
import { authService } from './services/authService';
import { bookingApiService } from './services/bookingApiService';
import { railwayService } from './services/railwayService';
import { LiveTrackingSnapshot } from './services/trackingEngine';
import {
  AdminSection,
  ChatAction,
  PageRoute,
  PassengerBooking,
  PassengerSection,
  SearchQuery,
  Station,
  Train,
  UserProfile,
} from './types/railway';
import { PublicHeader } from './components/PublicHeader';
import { SiteFooter } from './components/SiteFooter';
import { AssistantWidget } from './components/AssistantWidget';
import { LandingPage } from './pages/LandingPage';
import { ExploreTrainsPage } from './pages/ExploreTrainsPage';
import { AboutPage } from './pages/AboutPage';
import { AuthPage } from './pages/AuthPage';
import { PassengerDashboardPage } from './pages/PassengerDashboardPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { LiveTrackingPage } from './pages/LiveTrackingPage';
import { JourneyRescuePage } from './pages/JourneyRescuePage';

function getInitialRoute(): PageRoute {
  if (typeof window !== 'undefined') {
    if (window.location.pathname === '/live-tracking') return 'live-tracking';
    if (window.location.pathname === '/journey-rescue') return 'journey-rescue';
    if (window.location.pathname === '/admin') return 'admin';
  }
  return 'home';
}

export default function App() {
  const [route, setRoute] = useState<PageRoute>(getInitialRoute);
  const [passengerSection, setPassengerSection] = useState<PassengerSection>('overview');
  const [adminSection, setAdminSection] = useState<AdminSection>('overview');
  const [user, setUser] = useState<UserProfile | null>(() => authService.getSession());

  const [stations, setStations] = useState<Station[]>(() => railwayService.getStations());
  const [trains, setTrains] = useState<Train[]>(() => railwayService.getTrains());
  const [bookings, setBookings] = useState<PassengerBooking[]>(() =>
    railwayService.getBookings()
  );

  const [searchQuery, setSearchQuery] = useState<SearchQuery>({
    from: 'SBC',
    to: 'MAS',
    date: getRelativeDate(2),
    passengers: 1,
    travelClass: 'All',
  });

  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantPrefill, setAssistantPrefill] = useState<string | undefined>(undefined);
  const [pnrPrefill, setPnrPrefill] = useState<string | undefined>(undefined);
  const [trackedBookingId, setTrackedBookingId] = useState<string | undefined>(undefined);
  const [activeTrackingSnapshot, setActiveTrackingSnapshot] =
    useState<LiveTrackingSnapshot | null>(null);

  const refreshCatalogFromServer = useCallback(async () => {
    try {
      const [stRes, trRes] = await Promise.all([
        fetch('/api/stations'),
        fetch('/api/trains'),
      ]);
      const stData = await stRes.json().catch(() => null);
      const trData = await trRes.json().catch(() => null);
      if (Array.isArray(stData?.stations) && Array.isArray(trData?.trains)) {
        setStations(stData.stations);
        setTrains(trData.trains);
        railwayService.replaceStationsAndTrains(stData.stations, trData.trains);
      }
    } catch {
      // Keep cached catalog if server is temporarily unreachable
    }
  }, []);

  useEffect(() => {
    void refreshCatalogFromServer();
  }, [refreshCatalogFromServer]);

  // Load authoritative bookings from backend database when signed-in user changes
  useEffect(() => {
    if (!user) return;
    let active = true;
    void syncBookingsWithServer(user, bookings).then(async () => {
      if (!active) return;
      const res = await bookingApiService.fetchMyBookings(user);
      if (active && res.ok) {
        const merged = railwayService.upsertBookings(res.bookings);
        setBookings(merged);
      }
    });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const scrollTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const handlePopState = () => {
      if (window.location.pathname === '/live-tracking') {
        setRoute('live-tracking');
      } else if (window.location.pathname === '/journey-rescue') {
        setRoute('journey-rescue');
      } else if (window.location.pathname === '/admin') {
        setRoute('admin');
      } else {
        setRoute((prev) =>
          prev === 'live-tracking' ||
          prev === 'journey-rescue' ||
          prev === 'admin' ||
          prev === 'admin-dashboard'
            ? 'home'
            : prev
        );
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const syncUrlForRoute = (nextRoute: PageRoute) => {
    if (typeof window === 'undefined') return;
    if (nextRoute === 'live-tracking' && window.location.pathname !== '/live-tracking') {
      window.history.pushState({ route: 'live-tracking' }, '', '/live-tracking');
    } else if (nextRoute === 'journey-rescue' && window.location.pathname !== '/journey-rescue') {
      window.history.pushState({ route: 'journey-rescue' }, '', '/journey-rescue');
    } else if (
      (nextRoute === 'admin' || nextRoute === 'admin-dashboard') &&
      window.location.pathname !== '/admin'
    ) {
      window.history.pushState({ route: 'admin' }, '', '/admin');
    } else if (
      nextRoute !== 'live-tracking' &&
      nextRoute !== 'journey-rescue' &&
      nextRoute !== 'admin' &&
      nextRoute !== 'admin-dashboard' &&
      (window.location.pathname === '/live-tracking' ||
        window.location.pathname === '/journey-rescue' ||
        window.location.pathname === '/admin')
    ) {
      window.history.pushState({ route: nextRoute }, '', '/');
    }
  };

  const navigate = (nextRoute: PageRoute, nextPassengerSection?: PassengerSection) => {
    if (nextRoute === 'passenger-dashboard' && nextPassengerSection === 'live' && !user) {
      const demo = authService.getDemoPassenger();
      const session = authService.signIn(demo.email, 'demo1234', 'passenger');
      setUser(session);
    }
    if (nextPassengerSection) {
      setPassengerSection(nextPassengerSection);
    }
    syncUrlForRoute(nextRoute);
    setRoute(nextRoute);
    scrollTop();
  };

  const handleSearch = (query: SearchQuery) => {
    setSearchQuery(query);
    setRoute('explore');
    scrollTop();
  };

  const handleAuthenticated = (authenticatedUser: UserProfile) => {
    setUser(authenticatedUser);
    if (authenticatedUser.role === 'admin') {
      setAdminSection('overview');
      syncUrlForRoute('admin');
      setRoute('admin');
    } else {
      setPassengerSection('overview');
      syncUrlForRoute('passenger-dashboard');
      setRoute('passenger-dashboard');
    }
    scrollTop();
  };

  const handleOpenAdminDemo = () => {
    const admin = authService.getDemoAdmin();
    const session = authService.signIn(admin.email, 'admin1234', 'admin');
    setUser(session);
    setAdminSection('overview');
    syncUrlForRoute('admin');
    setRoute('admin');
    scrollTop();
  };

  const handleSwitchToPassenger = () => {
    const passenger = authService.getDemoPassenger();
    const session = authService.signIn(passenger.email, 'demo1234', 'passenger');
    setUser(session);
    setPassengerSection('overview');
    syncUrlForRoute('passenger-dashboard');
    setRoute('passenger-dashboard');
    scrollTop();
  };

  const handleSignOut = () => {
    authService.signOut();
    setUser(null);
    syncUrlForRoute('home');
    setRoute('home');
    scrollTop();
  };

  const handleBookingCreated = useCallback((booking: PassengerBooking) => {
    const merged = railwayService.upsertBookings([booking]);
    setBookings(merged);
    setTrains(railwayService.getTrains());
    setTrackedBookingId(booking.id);
  }, []);

  const handleBookingUpdated = useCallback((updated: PassengerBooking) => {
    const merged = railwayService.upsertBookings([updated]);
    setBookings(merged);
  }, []);

  const handleBookingsLoaded = useCallback((serverBookings: PassengerBooking[]) => {
    if (serverBookings.length === 0) return;
    const merged = railwayService.upsertBookings(serverBookings);
    setBookings(merged);
  }, []);

  const handleAgentBookingsConfirmed = (tickets: PassengerBooking[]) => {
    const merged = railwayService.upsertBookings(tickets);
    setBookings(merged);
    if (tickets[0]) {
      setTrackedBookingId(tickets[0].id);
    }
  };

  const handleTrackBooking = (bookingId: string) => {
    if (!user) {
      const demo = authService.getDemoPassenger();
      const session = authService.signIn(demo.email, 'demo1234', 'passenger');
      setUser(session);
    }
    setTrackedBookingId(bookingId);
    syncUrlForRoute('live-tracking');
    setRoute('live-tracking');
    scrollTop();
  };

  const handleCancelBooking = (bookingId: string) => {
    setBookings(railwayService.updateBookingStatus(bookingId, 'Cancelled'));
  };

  const handleOpenAssistant = (prefillPrompt?: string) => {
    setAssistantPrefill(prefillPrompt);
    setAssistantOpen(true);
  };

  const handleAssistantAction = (action: ChatAction) => {
    if (action.search) {
      setSearchQuery((prev) => ({
        ...prev,
        ...action.search,
      }));
    }
    if (action.pnr) {
      setPnrPrefill(action.pnr);
    }
    if (action.route === 'passenger-dashboard' && !user) {
      const demo = authService.getDemoPassenger();
      const session = authService.signIn(demo.email, 'demo1234', 'passenger');
      setUser(session);
    }
    if (action.passengerSection) {
      setPassengerSection(action.passengerSection);
    }
    if (action.route) {
      setRoute(action.route);
      scrollTop();
    }
    setAssistantOpen(false);
  };

  const isPublicLayout =
    route === 'home' ||
    route === 'explore' ||
    route === 'live-tracking' ||
    route === 'journey-rescue' ||
    route === 'about';
  const showAssistant =
    route === 'home' ||
    route === 'explore' ||
    route === 'live-tracking' ||
    route === 'journey-rescue' ||
    route === 'about' ||
    route === 'passenger-dashboard';

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F0E6] text-[#252A30]">
      {isPublicLayout && (
        <PublicHeader
          activeRoute={route}
          user={user}
          transparentOnHero={false}
          onNavigate={navigate}
        />
      )}

      <div className="flex-1 flex flex-col">
        {route === 'home' && (
          <LandingPage
            stations={stations}
            searchQuery={searchQuery}
            onSearch={handleSearch}
            onNavigate={navigate}
            onOpenAssistant={handleOpenAssistant}
          />
        )}

        {route === 'live-tracking' && (
          <LiveTrackingPage
            user={user}
            stations={stations}
            initialBookingId={trackedBookingId}
            onRequireAuth={() => navigate('auth')}
            onNavigate={navigate}
            onAskAssistant={handleOpenAssistant}
          />
        )}

        {route === 'journey-rescue' && (
          <JourneyRescuePage
            user={user}
            initialBookingId={trackedBookingId}
            onRequireAuth={() => navigate('auth')}
            onNavigate={navigate}
            onTrackBooking={handleTrackBooking}
          />
        )}

        {route === 'explore' && (
          <ExploreTrainsPage
            stations={stations}
            trains={trains}
            searchQuery={searchQuery}
            user={user}
            onSearch={handleSearch}
            onRequireAuth={() => navigate('auth')}
            onBookingCreated={handleBookingCreated}
            onTrackBooking={handleTrackBooking}
            onOpenMyBookings={() => navigate('passenger-dashboard', 'bookings')}
          />
        )}

        {route === 'about' && (
          <AboutPage
            onNavigate={navigate}
            onOpenAdminDemo={handleOpenAdminDemo}
          />
        )}

        {route === 'auth' && (
          <AuthPage
            onAuthenticated={handleAuthenticated}
            onNavigate={navigate}
          />
        )}

        {route === 'passenger-dashboard' && (
          <PassengerDashboardPage
            user={user || authService.getDemoPassenger()}
            stations={stations}
            bookings={bookings}
            activeSection={passengerSection}
            searchQuery={searchQuery}
            initialPnr={pnrPrefill}
            trackedBookingId={trackedBookingId}
            onSelectTrackedBooking={setTrackedBookingId}
            onSyncTrackingSnapshot={setActiveTrackingSnapshot}
            onAskAssistant={handleOpenAssistant}
            onChangeSection={setPassengerSection}
            onSearch={handleSearch}
            onNavigate={navigate}
            onCancelBooking={handleCancelBooking}
            onBookingUpdated={handleBookingUpdated}
            onBookingsLoaded={handleBookingsLoaded}
            onSignOut={handleSignOut}
            onSwitchToAdmin={handleOpenAdminDemo}
          />
        )}

        {(route === 'admin' || route === 'admin-dashboard') && (
          <AdminDashboardPage
            user={user}
            activeSection={adminSection}
            onChangeSection={setAdminSection}
            onNavigate={navigate}
            onSwitchToPassenger={handleSwitchToPassenger}
            onRequireAuth={() => navigate('auth')}
            onSignOut={handleSignOut}
            onDataMutated={() => void refreshCatalogFromServer()}
          />
        )}
      </div>

      {isPublicLayout && (
        <SiteFooter
          onNavigate={navigate}
          onOpenAdminDemo={handleOpenAdminDemo}
          onOpenAssistant={() => handleOpenAssistant()}
        />
      )}

      {showAssistant && (
        <AssistantWidget
          isOpen={assistantOpen}
          user={user}
          stations={stations}
          prefillPrompt={assistantPrefill}
          activeTrackingSnapshot={activeTrackingSnapshot}
          onToggle={setAssistantOpen}
          onClearPrefill={() => setAssistantPrefill(undefined)}
          onAction={handleAssistantAction}
          onBookingsConfirmed={handleAgentBookingsConfirmed}
          onRequireAuth={() => navigate('auth')}
        />
      )}
    </div>
  );
}
