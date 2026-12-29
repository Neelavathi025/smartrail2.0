import { ArrowRight } from 'lucide-react';
import { SMARTRAIL_IMAGES } from '../services/config';
import { PageRoute } from '../types/railway';
import { SmartImage } from '../components/ui/SmartImage';

interface AboutPageProps {
  onNavigate: (route: PageRoute) => void;
  onOpenAdminDemo: () => void;
}

const ARCHITECTURE_STAGES = [
  {
    stage: '01',
    title: 'Indian Railways Frontend & Search Experience',
    status: 'Active',
    summary:
      'React, TypeScript, and Tailwind platform built for official Indian station codes (SBC, YPR, MAS, MYS, HYB, NDLS, CSMT, HWH, ERS, PUNE), SL/3A/2A/1A/CC/EC/2S classes, INR fares, DD-MM-YYYY dates, IST timings, and 10-digit PNRs.',
  },
  {
    stage: '02',
    title: 'Connecting Journey Engine & Smart Stop Alerts',
    status: 'Active (Demo)',
    summary:
      'Validates 1- and 2-interchange train connections across Indian junctions and runs simulated live tracking with 60, 30, and 10 minute destination stop alerts.',
  },
  {
    stage: '03',
    title: 'Firebase Auth, Firestore & FCM Push Infrastructure',
    status: 'Prepared',
    summary:
      'Decoupled service layer ready for Firebase Authentication, Firestore persistence, and Firebase Cloud Messaging alerts with duplicate suppression keys.',
  },
  {
    stage: '04',
    title: 'Gemini-Powered Railway Enquiry Booking Agent',
    status: 'Server-Connected',
    summary:
      'Server-side /api/assistant/chat route using @google/genai function calling connected directly to SmartRail backend search, availability, fare, PNR, and explicit-confirmation booking tools.',
  },
];

export function AboutPage({ onNavigate, onOpenAdminDemo }: AboutPageProps) {
  return (
    <div className="bg-[#F4F0E6] text-[#252A30]">
      <section className="bg-[#17365D] text-white border-b-4 border-[#E5B52B] py-14 sm:py-16">
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7">
            <span className="station-sign px-2.5 py-0.5 text-xs rounded-[1px] inline-block mb-4">
              About SmartRail 2.0
            </span>
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-wide leading-tight">
              A Modern Digital Blueprint for Indian Rail Travel.
            </h1>
            <p className="mt-4 text-base text-[#D9E2EC] leading-relaxed max-w-2xl">
              SmartRail 2.0 draws visual inspiration from Indian railway stations, platform
              departure boards, and enquiry desks. It uses academic demonstration data and is not
              affiliated with IRCTC or Indian Railways.
            </p>
          </div>
          <div className="lg:col-span-5 overflow-hidden rounded-[2px] border-2 border-[#E5B52B] aspect-[4/3]">
            <SmartImage
              src={SMARTRAIL_IMAGES.stationInterior}
              alt="Indian railway junction platform with steel blue truss arches"
              className="w-full h-full object-cover"
              fallbackTitle="SmartRail Architecture"
            />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1280px] px-5 sm:px-8 py-14 sm:py-16">
        <div className="pb-4 border-b-2 border-[#17365D] mb-8 max-w-2xl">
          <h2 className="font-display text-3xl font-extrabold uppercase text-[#17365D]">
            Platform Architecture &amp; Roadmap
          </h2>
          <p className="mt-1 text-sm text-[#4F5863]">
            Modular TypeScript services separating UI, departure-board search, alerts, and the server-side Gemini booking agent.
          </p>
        </div>

        <div className="bg-white rounded-[2px] border-2 border-[#17365D] divide-y divide-[#CFC6B4]">
          {ARCHITECTURE_STAGES.map((item) => (
            <div
              key={item.stage}
              className="p-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-start"
            >
              <div className="md:col-span-1">
                <span className="station-sign px-2 py-0.5 text-xs rounded-[1px]">
                  {item.stage}
                </span>
              </div>
              <div className="md:col-span-8">
                <h3 className="font-display text-xl font-bold uppercase text-[#17365D]">
                  {item.title}
                </h3>
                <p className="mt-1 text-sm text-[#4F5863] leading-relaxed">{item.summary}</p>
              </div>
              <div className="md:col-span-3 md:text-right font-mono text-xs font-bold uppercase text-[#26734D] pt-1">
                {item.status}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('explore')}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] text-white font-display text-base font-bold uppercase tracking-wider cursor-pointer"
          >
            <span>Open Departure Board</span>
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenAdminDemo}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-[2px] border-2 border-[#17365D] bg-white text-[#17365D] font-display text-base font-bold uppercase tracking-wider hover:bg-[#FCF4D9] cursor-pointer"
          >
            <span>Station Control Console</span>
          </button>
        </div>
      </section>
    </div>
  );
}
