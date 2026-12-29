import { ArrowRight } from 'lucide-react';
import {
  FEATURED_CORRIDORS,
  formatCurrency,
} from '../data/seedData';
import { SMARTRAIL_IMAGES } from '../services/config';
import {
  PageRoute,
  PassengerSection,
  SearchQuery,
  Station,
} from '../types/railway';
import { TrainSearchForm } from '../components/TrainSearchForm';
import { SmartImage } from '../components/ui/SmartImage';

interface LandingPageProps {
  stations: Station[];
  searchQuery: SearchQuery;
  onSearch: (query: SearchQuery) => void;
  onNavigate: (route: PageRoute, passengerSection?: PassengerSection) => void;
  onOpenAssistant: (prefillPrompt?: string) => void;
}

function RouteLineGraphic({ from, via, to }: { from: string; via: string; to: string }) {
  return (
    <div className="bg-[#EFEAE0] border-b border-[#CFC6B4] px-4 py-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="station-sign px-2 py-0.5 text-xs rounded-[1px] shrink-0">
          {from}
        </span>

        <div className="flex-1 flex items-center gap-1 min-w-0">
          <span className="h-[3px] flex-1 bg-[#17365D]" />
          <span className="px-1.5 py-0.5 rounded-[1px] bg-white border border-[#17365D] font-mono text-[9px] font-semibold text-[#17365D] uppercase shrink-0">
            via {via}
          </span>
          <span className="h-[3px] flex-1 bg-[#17365D]" />
        </div>

        <span className="px-2 py-0.5 rounded-[1px] bg-[#26734D] text-white border border-[#1C573A] font-board text-xs font-bold tracking-wider uppercase shrink-0">
          {to}
        </span>
      </div>
    </div>
  );
}

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Search Your Journey',
    description: 'Select origin and destination stations by name or code, journey date (DD-MM-YYYY), passengers, and class.',
  },
  {
    step: '02',
    title: 'Compare Trains',
    description: 'Review the digital departure board for direct services and validated connecting junctions with IST timings.',
  },
  {
    step: '03',
    title: 'Book Your Ticket',
    description: 'Choose quota and travel class (SL to 1A) to generate a demonstration 10-digit PNR with berth allocation.',
  },
  {
    step: '04',
    title: 'Track Your Journey',
    description: 'Monitor simulated station progress on the digital live board and receive 60, 30, and 10 minute stop alerts.',
  },
];

export function LandingPage({
  stations,
  searchQuery,
  onSearch,
  onNavigate,
  onOpenAssistant,
}: LandingPageProps) {
  const scrollToSection = (id: string, focusId?: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (focusId) {
      window.setTimeout(() => {
        document.getElementById(focusId)?.focus();
      }, 400);
    }
  };

  const features = [
    {
      code: 'F-01',
      title: 'Direct Train Search',
      subtitle: 'Discover direct train journeys.',
      detail: 'Search official station codes across Vande Bharat, Shatabdi, Rajdhani, and Superfast Express services.',
      actionLabel: 'Open Departure Board',
      onAction: () => onNavigate('explore'),
    },
    {
      code: 'F-02',
      title: 'Smart Connecting Routes',
      subtitle: 'Find journeys with intermediate interchange stations.',
      detail: 'Shows valid 1 or 2 stop connections with clear junction change-train signage and waiting windows.',
      actionLabel: 'Check MYS → NDLS',
      onAction: () =>
        onSearch({
          from: 'MYS',
          to: 'NDLS',
          date: searchQuery.date,
          passengers: searchQuery.passengers,
          travelClass: 'All',
        }),
    },
    {
      code: 'F-03',
      title: 'AI Booking Assistant',
      subtitle: 'Get conversational journey planning and booking assistance.',
      detail: 'Designed like a practical railway enquiry counter to search routes, compare INR fares, and confirm bookings.',
      actionLabel: 'Open Enquiry Counter',
      onAction: () => onOpenAssistant(),
    },
    {
      code: 'F-04',
      title: 'Live Journey Tracking',
      subtitle: 'Track journeys and receive destination alerts.',
      detail: 'Check previous station, current position, next halt, platform, coach, and arrival estimates in simulated mode.',
      actionLabel: 'Open Live Train Board',
      onAction: () => onNavigate('passenger-dashboard', 'live'),
    },
  ];

  return (
    <div className="bg-[#F4F0E6] text-[#252A30]">
      {/* 1. Authentic Indian Railway Platform Hero */}
      <section className="relative bg-[#102642] text-white border-b-4 border-[#E5B52B]">
        <div className="absolute inset-0 overflow-hidden">
          <SmartImage
            src={SMARTRAIL_IMAGES.heroTrain}
            alt="Indian passenger express train arriving at a steel-blue arched railway station platform in morning sunlight"
            className="w-full h-full object-cover object-center"
            fallbackTitle="SmartRail 2.0 Station Platform"
          />
          <div className="absolute inset-0 bg-[#102642]/68" />
        </div>

        <div className="relative mx-auto max-w-[1280px] px-5 sm:px-8 pt-14 sm:pt-20 pb-24 sm:pb-28">
          <div className="max-w-2xl">
            <div className="inline-block station-sign px-3 py-1 text-xs sm:text-sm rounded-[2px] mb-5">
              Station Reservation &amp; Enquiry Portal · Demo Data
            </div>
            <h1
              className="font-display font-extrabold uppercase tracking-wide text-white leading-[1.02]"
              style={{ fontSize: 'clamp(2.65rem, 5.2vw, 4.4rem)' }}
            >
              Your Journey, Made Smarter.
            </h1>
            <p className="mt-4 text-base sm:text-lg leading-relaxed text-[#F4F0E6] max-w-xl font-medium">
              Discover direct and connecting Indian railway journeys with intelligent route
              planning and AI-powered booking assistance.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => scrollToSection('search-panel', 'from-hero')}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] text-white font-display text-base font-bold uppercase tracking-wider border-2 border-[#1C573A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Search Trains</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('features')}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-[2px] bg-[#17365D] hover:bg-[#204A7F] text-white font-display text-base font-bold uppercase tracking-wider border-2 border-white/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Explore Features</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Prominent Reservation Counter Search Panel */}
      <section
        id="search-panel"
        className="relative z-20 mx-auto max-w-[1280px] px-5 sm:px-8 -mt-14 scroll-mt-24"
        aria-label="Train search panel"
      >
        <TrainSearchForm
          stations={stations}
          initialQuery={searchQuery}
          onSearch={onSearch}
          variant="hero"
        />

        {/* Digital Station Information Strip */}
        <div className="mt-3 bg-[#252A30] text-[#F4F0E6] rounded-[2px] border border-[#1A1D21] px-5 py-3 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#E5B52B]">
              Stations
            </p>
            <p className="font-board text-lg font-bold text-white leading-tight">
              10 Major Junctions
            </p>
          </div>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#E5B52B]">
              Classes
            </p>
            <p className="font-board text-lg font-bold text-white leading-tight">
              SL · 3A · 2A · 1A · CC · EC · 2S
            </p>
          </div>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#E5B52B]">
              Connections
            </p>
            <p className="font-board text-lg font-bold text-white leading-tight">
              1–2 Stop Validated
            </p>
          </div>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#E5B52B]">
              Format
            </p>
            <p className="font-board text-lg font-bold text-white leading-tight">
              IST · DD-MM-YYYY · ₹ INR
            </p>
          </div>
        </div>
        <p className="mt-2 text-xs text-[#4F5863]">
          Note: All timetables, ₹ fares, and AVL/RAC/WL seat counts are academic demonstration records and are not connected to live IRCTC or Indian Railways servers.
        </p>
      </section>

      {/* 3. Popular Routes — Printed Corridor Timetable Cards */}
      <section className="mx-auto max-w-[1280px] px-5 sm:px-8 py-14 sm:py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b-2 border-[#17365D] mb-8">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-[#8C6300] mb-1">
              Key Indian Rail Corridors · Demo Schedules
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-wide text-[#17365D]">
              Popular Routes
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('explore')}
            className="inline-flex items-center gap-2 font-display text-base font-bold uppercase tracking-wider text-[#17365D] hover:text-[#26734D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Full Departure Board</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEATURED_CORRIDORS.map((corridor) => (
            <article
              key={corridor.id}
              className="bg-white rounded-[2px] border border-[#BFB59E] flex flex-col hover:border-[#17365D] transition-colors"
            >
              <RouteLineGraphic
                from={corridor.from}
                via={corridor.via}
                to={corridor.to}
              />

              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div>
                  <h3 className="font-display text-2xl font-bold uppercase tracking-wide text-[#17365D]">
                    {corridor.title}
                  </h3>
                  <p className="mt-1 text-sm text-[#4F5863] leading-relaxed">
                    {corridor.summary}
                  </p>
                  <p className="mt-3 font-mono text-xs text-[#252A30] tabular-nums">
                    {corridor.duration} · {corridor.distanceKm.toLocaleString('en-IN')} km ·{' '}
                    {corridor.dailyTrains} daily trains
                  </p>
                </div>

                <div className="pt-3.5 ticket-seam flex items-center justify-between gap-3">
                  <div>
                    <p className="font-mono text-[10px] uppercase text-[#4F5863]">
                      Starting Fare
                    </p>
                    <p className="font-board text-2xl font-bold text-[#17365D] leading-none mt-0.5 tabular-nums">
                      {formatCurrency(corridor.startingFare)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onSearch({
                        from: corridor.from,
                        to: corridor.to,
                        date: searchQuery.date,
                        passengers: searchQuery.passengers,
                        travelClass: 'All',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#17365D] hover:bg-[#26734D] text-white font-display text-sm font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Search Route</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 4. SmartRail Features — Station Services Directory */}
      <section
        id="features"
        className="bg-[#EAE4D6] border-y-2 border-[#CFC6B4] py-14 sm:py-16 scroll-mt-20"
      >
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
          <div className="pb-4 border-b-2 border-[#17365D] mb-8 max-w-2xl">
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-[#8C6300] mb-1">
              Platform Services Directory
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-wide text-[#17365D]">
              SmartRail Features
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {features.map((feature) => (
              <article
                key={feature.code}
                className="bg-white rounded-[2px] border border-[#BFB59E] border-t-4 border-t-[#17365D] p-5 flex flex-col justify-between"
              >
                <div>
                  <span className="font-mono text-[11px] font-bold text-[#8C6300] bg-[#FCF4D9] border border-[#E5CE85] px-2 py-0.5 rounded-[1px]">
                    {feature.code}
                  </span>
                  <h3 className="mt-3 font-display text-xl font-bold uppercase tracking-wide text-[#17365D]">
                    {feature.title}
                  </h3>
                  <p className="mt-1 text-sm font-semibold text-[#26734D]">
                    {feature.subtitle}
                  </p>
                  <p className="mt-2 text-sm text-[#4F5863] leading-relaxed">
                    {feature.detail}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={feature.onAction}
                  className="mt-5 pt-3 ticket-seam inline-flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#17365D] hover:text-[#26734D] transition-colors cursor-pointer"
                >
                  <span>{feature.actionLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </article>
            ))}
          </div>

          {/* Authentic Railway Platform Photography Strip */}
          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-5">
            <figure className="bg-white border border-[#BFB59E] rounded-[2px] overflow-hidden">
              <div className="aspect-[16/9] overflow-hidden">
                <SmartImage
                  src={SMARTRAIL_IMAGES.stationInterior}
                  alt="Wide refurbished Indian railway junction with steel blue truss arches and passenger express trains"
                  className="w-full h-full object-cover"
                  fallbackTitle="Indian Railway Junction Platform"
                />
              </div>
              <figcaption className="px-4 py-3 border-t-2 border-[#E5B52B] flex items-center justify-between gap-3">
                <span className="font-display text-base font-bold uppercase text-[#17365D]">
                  Connecting Junction Planning
                </span>
                <span className="font-mono text-[11px] text-[#4F5863]">1–2 Interchanges</span>
              </figcaption>
            </figure>

            <figure className="bg-white border border-[#BFB59E] rounded-[2px] overflow-hidden">
              <div className="aspect-[16/9] overflow-hidden">
                <SmartImage
                  src={SMARTRAIL_IMAGES.coastalExpress}
                  alt="Indian passenger express train crossing a stone arch viaduct in misty Western Ghats hills"
                  className="w-full h-full object-cover"
                  fallbackTitle="Indian Mountain Rail Viaduct"
                />
              </div>
              <figcaption className="px-4 py-3 border-t-2 border-[#E5B52B] flex items-center justify-between gap-3">
                <span className="font-display text-base font-bold uppercase text-[#17365D]">
                  Live Station Progress &amp; Stop Alerts
                </span>
                <span className="font-mono text-[11px] text-[#4F5863]">60 / 30 / 10 min</span>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      {/* 5. How SmartRail Works — 4-Stop Route Line */}
      <section className="mx-auto max-w-[1280px] px-5 sm:px-8 py-14 sm:py-16">
        <div className="pb-4 border-b-2 border-[#17365D] mb-10 max-w-2xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-[#8C6300] mb-1">
            Passenger Journey Guide
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-wide text-[#17365D]">
            How SmartRail Works
          </h2>
        </div>

        <div className="relative grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div
            aria-hidden="true"
            className="hidden lg:block absolute top-6 left-8 right-8 h-[4px] bg-[#17365D]"
          />

          {HOW_IT_WORKS_STEPS.map((item) => (
            <div key={item.step} className="relative flex flex-col">
              <div className="relative z-10 inline-flex items-center gap-2 self-start bg-[#E5B52B] text-[#1A1D21] border-2 border-[#1A1D21] px-3 py-1.5 rounded-[2px] font-board text-lg font-extrabold">
                <span>STOP {item.step}</span>
              </div>

              <div className="mt-4 bg-white border border-[#BFB59E] rounded-[2px] p-5 flex-1">
                <h3 className="font-display text-xl font-bold uppercase tracking-wide text-[#17365D]">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm text-[#4F5863] leading-relaxed">
                  {item.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Railway Enquiry Counter Introduction */}
      <section className="mx-auto max-w-[1280px] px-5 sm:px-8 pb-16">
        <div className="bg-[#17365D] text-white border-2 border-[#102642] border-t-4 border-t-[#E5B52B] rounded-[2px] grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-between">
            <div>
              <span className="station-sign px-2.5 py-0.5 text-xs rounded-[1px] inline-block mb-4">
                Enquiry &amp; Booking Desk
              </span>
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-wide text-white leading-tight">
                Ask the SmartRail Enquiry Assistant.
              </h2>
              <p className="mt-3 text-base text-[#D9E2EC] leading-relaxed max-w-xl">
                Ask in plain English for train schedules, connecting junctions, SL to 1A INR fares,
                seat availability, PNR status, or step-by-step ticket booking confirmation.
              </p>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenAssistant()}
                className="px-5 py-2.5 rounded-[2px] bg-[#E5B52B] hover:bg-[#D4A620] text-[#17365D] font-display text-base font-bold uppercase tracking-wider cursor-pointer"
              >
                Open Enquiry Counter
              </button>
              <button
                type="button"
                onClick={() => onNavigate('auth')}
                className="px-5 py-2.5 rounded-[2px] border-2 border-white/70 hover:bg-[#102642] text-white font-display text-base font-bold uppercase tracking-wider cursor-pointer"
              >
                Login / Register
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#252A30] p-7 sm:p-10 border-t lg:border-t-0 lg:border-l border-white/15 flex flex-col justify-center space-y-3">
            <p className="font-mono text-[11px] uppercase tracking-widest text-[#E5B52B]">
              Quick Enquiry Examples
            </p>
            {[
              'Find trains from Bengaluru to Chennai tomorrow',
              'Show connecting trains from MYS to NDLS',
              'Show trains with available sleeper seats',
              'Where is my train 12028 currently?',
            ].map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => onOpenAssistant(prompt)}
                className="w-full text-left px-3.5 py-2.5 rounded-[2px] bg-[#1A1E23] hover:bg-[#26734D] border border-white/15 text-xs font-medium text-[#F4F0E6] flex items-center justify-between gap-2 transition-colors cursor-pointer"
              >
                <span>{prompt}</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#E5B52B] shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
