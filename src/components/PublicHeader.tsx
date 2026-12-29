import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { PageRoute, PassengerSection, UserProfile } from '../types/railway';
import { BrandMark } from './ui/BrandMark';

interface PublicHeaderProps {
  activeRoute: PageRoute;
  user: UserProfile | null;
  transparentOnHero?: boolean;
  onNavigate: (route: PageRoute, passengerSection?: PassengerSection) => void;
}

export function PublicHeader({
  activeRoute,
  user,
  onNavigate,
}: PublicHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { label: string; route: PageRoute; section?: PassengerSection }[] = [
    { label: 'Home', route: 'home' },
    { label: 'Explore Trains', route: 'explore' },
    { label: 'My Bookings', route: 'passenger-dashboard', section: 'bookings' },
    { label: 'Live Tracking', route: 'live-tracking' },
    { label: 'Journey Rescue', route: 'journey-rescue' },
    { label: 'About Us', route: 'about' },
  ];

  const handleLinkClick = (route: PageRoute, section?: PassengerSection) => {
    setMobileOpen(false);
    if (route === 'passenger-dashboard' && section === 'bookings' && !user) {
      onNavigate('auth');
      return;
    }
    onNavigate(route, section);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#17365D] text-white border-b-[3px] border-[#E5B52B]">
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8 h-16 flex items-center justify-between gap-6">
        {/* Brand Railway Sign */}
        <button
          type="button"
          onClick={() => handleLinkClick('home')}
          className="cursor-pointer whitespace-nowrap shrink-0 text-left"
          aria-label="SmartRail 2.0 Home"
        >
          <BrandMark variant="light" />
        </button>

        {/* Desktop Station Navigation */}
        <nav
          className="hidden lg:flex items-center gap-6 xl:gap-7"
          aria-label="Primary navigation"
        >
          {navItems.map((item) => {
            const isActive =
              (item.route === 'home' && activeRoute === 'home') ||
              (item.route === 'explore' && activeRoute === 'explore') ||
              (item.route === 'live-tracking' && activeRoute === 'live-tracking') ||
              (item.route === 'journey-rescue' && activeRoute === 'journey-rescue') ||
              (item.route === 'about' && activeRoute === 'about');
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => handleLinkClick(item.route, item.section)}
                className={`relative py-2 font-display text-base font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive ? 'text-[#E5B52B]' : 'text-[#E6EBF1] hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute left-0 right-0 bottom-0 h-[3px] bg-[#E5B52B]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Desktop Primary Action */}
        <div className="hidden lg:flex items-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={() =>
                handleLinkClick(
                  user.role === 'admin' ? 'admin-dashboard' : 'passenger-dashboard',
                  'overview'
                )
              }
              className="px-4 py-2 rounded-[2px] bg-[#E5B52B] hover:bg-[#D4A620] text-[#17365D] font-display text-sm font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors cursor-pointer border border-[#1A1D21]/30"
            >
              {user.role === 'admin' ? 'Admin Control' : 'My Dashboard'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleLinkClick('auth')}
              className="px-4 py-2 rounded-[2px] bg-[#E5B52B] hover:bg-[#D4A620] text-[#17365D] font-display text-sm font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors cursor-pointer border border-[#1A1D21]/30"
            >
              Login / Register
            </button>
          )}
        </div>

        {/* Mobile / Tablet Menu Trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="lg:hidden p-2 rounded-[2px] text-white hover:bg-[#102642] shrink-0 cursor-pointer border border-white/20"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile / Tablet Dropdown */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/15 bg-[#102642] px-5 py-4 space-y-1">
          {navItems.map((item) => {
            const isActive =
              (item.route === 'home' && activeRoute === 'home') ||
              (item.route === 'explore' && activeRoute === 'explore') ||
              (item.route === 'live-tracking' && activeRoute === 'live-tracking') ||
              (item.route === 'journey-rescue' && activeRoute === 'journey-rescue') ||
              (item.route === 'about' && activeRoute === 'about');
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => handleLinkClick(item.route, item.section)}
                className={`block w-full text-left px-3 py-2.5 rounded-[2px] font-display text-base font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#E5B52B] text-[#17365D]'
                    : 'text-[#E6EBF1] hover:bg-[#17365D]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <div className="pt-3 mt-2 border-t border-white/15">
            <button
              type="button"
              onClick={() =>
                handleLinkClick(
                  user
                    ? user.role === 'admin'
                      ? 'admin-dashboard'
                      : 'passenger-dashboard'
                    : 'auth',
                  'overview'
                )
              }
              className="w-full py-2.5 px-4 rounded-[2px] bg-[#E5B52B] text-[#17365D] font-display text-sm font-bold uppercase tracking-wider hover:bg-[#D4A620] transition-colors cursor-pointer"
            >
              {user
                ? user.role === 'admin'
                  ? 'Open Admin Control'
                  : 'Open Passenger Dashboard'
                : 'Login / Register'}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
