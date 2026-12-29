import { PageRoute, PassengerSection } from '../types/railway';
import { BrandMark } from './ui/BrandMark';

interface SiteFooterProps {
  onNavigate: (route: PageRoute, passengerSection?: PassengerSection) => void;
  onOpenAdminDemo: () => void;
  onOpenAssistant: () => void;
}

export function SiteFooter({
  onNavigate,
  onOpenAdminDemo,
  onOpenAssistant,
}: SiteFooterProps) {
  return (
    <footer className="bg-[#17365D] text-[#E6EBF1] border-t-4 border-[#E5B52B]">
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
          <div className="md:col-span-5 space-y-4">
            <BrandMark variant="light" />
            <p className="text-sm leading-relaxed text-[#D0DBE8] max-w-sm">
              A digital Indian railway reservation and timetable platform inspired by real
              station signage, departure boards, and enquiry counters.
            </p>
            <div className="inline-block border border-[#E5B52B]/60 bg-[#102642] px-3 py-1.5 rounded-[2px] text-[11px] text-[#E5B52B] font-medium">
              Academic demonstration project — NOT affiliated with IRCTC or Indian Railways.
            </div>
          </div>

          <div className="md:col-span-2 space-y-3">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[#E5B52B]">
              Station Menu
            </h3>
            <ul className="space-y-2 text-sm text-[#D0DBE8]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  className="hover:text-[#E5B52B] transition-colors cursor-pointer"
                >
                  Home Portal
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('explore')}
                  className="hover:text-[#E5B52B] transition-colors cursor-pointer"
                >
                  Departure Board
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="hover:text-[#E5B52B] transition-colors cursor-pointer"
                >
                  About SmartRail
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenAssistant}
                  className="hover:text-[#E5B52B] transition-colors cursor-pointer"
                >
                  Enquiry Counter
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[#E5B52B]">
              Passenger Services
            </h3>
            <ul className="space-y-2 text-sm text-[#D0DBE8]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('auth')}
                  className="hover:text-[#E5B52B] transition-colors cursor-pointer"
                >
                  Passenger Login / Register
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('passenger-dashboard', 'pnr')}
                  className="hover:text-[#E5B52B] transition-colors cursor-pointer"
                >
                  10-Digit PNR Enquiry
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('live-tracking')}
                  className="hover:text-[#E5B52B] transition-colors cursor-pointer"
                >
                  Live Tracking (/live-tracking)
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('journey-rescue')}
                  className="hover:text-[#E5B52B] transition-colors cursor-pointer"
                >
                  Journey Rescue (/journey-rescue)
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenAdminDemo}
                  className="hover:text-[#E5B52B] transition-colors cursor-pointer"
                >
                  Station Control (Admin)
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-2 space-y-3">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[#E5B52B]">
              Enquiry Desk
            </h3>
            <ul className="space-y-2 text-sm text-[#D0DBE8]">
              <li>Simulated Helpline</li>
              <li className="font-mono text-xs text-white tabular-nums">
                +91 1800-555-0139
              </li>
              <li className="text-xs text-[#D0DBE8]">help@smartrail.in</li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-5 border-t border-white/15 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#B8C7D9]">
          <p>© {new Date().getFullYear()} SmartRail 2.0 · Indian Railway Technology Project.</p>
          <p className="font-mono text-[11px] uppercase tracking-wider">
            Times in IST (24h) · Dates DD-MM-YYYY · Fares ₹ INR
          </p>
        </div>
      </div>
    </footer>
  );
}
