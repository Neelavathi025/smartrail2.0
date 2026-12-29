import { useState } from 'react';
import { MapPin, TrainFront } from 'lucide-react';
import {
  LiveTrackingSnapshot,
  StopStatusItem,
} from '../../services/trackingEngine';

interface InteractiveRouteMapProps {
  snapshot: LiveTrackingSnapshot;
}

export function InteractiveRouteMap({ snapshot }: InteractiveRouteMapProps) {
  const [selectedStopCode, setSelectedStopCode] = useState<string | null>(null);

  if (!snapshot.available || snapshot.stops.length === 0) {
    return (
      <div className="bg-[#F4F0E6] rounded-[2px] border border-[#BFB59E] p-10 text-center">
        <MapPin className="h-7 w-7 text-[#4F5863] mx-auto mb-2" />
        <p className="font-display text-lg font-bold uppercase text-[#17365D]">
          Route Map Unavailable
        </p>
        <p className="text-xs text-[#4F5863] mt-1">
          No station sequence is currently available from the tracking feed for {snapshot.trainNumber}.
        </p>
      </div>
    );
  }

  const stops = snapshot.stops;
  const trainX = snapshot.mapPosition.x;
  const trainY = snapshot.mapPosition.y;

  const passedPoints: string[] = [];
  const remainingPoints: string[] = [];
  let trainInserted = false;

  for (let i = 0; i < stops.length; i++) {
    const s = stops[i];
    if (s.state === 'passed' || s.state === 'current') {
      passedPoints.push(`${s.mapX},${s.mapY}`);
    } else {
      if (!trainInserted) {
        passedPoints.push(`${trainX},${trainY}`);
        remainingPoints.push(`${trainX},${trainY}`);
        trainInserted = true;
      }
      remainingPoints.push(`${s.mapX},${s.mapY}`);
    }
  }

  if (!trainInserted && stops.length > 0) {
    passedPoints.push(`${trainX},${trainY}`);
  }

  const fullPath = stops.map((s) => `${s.mapX},${s.mapY}`).join(' ');
  const activeStop: StopStatusItem =
    stops.find((s) => s.code === selectedStopCode) ||
    stops.find((s) => s.code === snapshot.nextStation?.code) ||
    stops[stops.length - 1];

  return (
    <div className="border-2 border-[#17365D] rounded-[2px] bg-[#F9F7F2] overflow-hidden">
      <div className="px-4 py-2 border-b border-[#CFC6B4] bg-[#EAE4D6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#252A30]">
        <span className="font-display text-sm font-bold uppercase tracking-wider text-[#17365D]">
          {snapshot.corridorName}
        </span>
        <div className="flex flex-wrap items-center gap-4 font-mono text-[10px] uppercase">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#17365D]" />
            <span>Passed</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#26734D]" />
            <span>Completed</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[1px] bg-[#E5B52B] border border-[#1A1D21]" />
            <span>Train Position</span>
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox="0 0 900 260"
          className="w-full min-w-[620px] h-auto block"
          role="img"
          aria-label={`Interactive route map for ${snapshot.trainName}`}
        >
          <defs>
            <pattern id="railGrid" width="45" height="45" patternUnits="userSpaceOnUse">
              <path d="M 45 0 L 0 0 0 45" fill="none" stroke="#E2DAC8" strokeWidth="0.8" />
            </pattern>
          </defs>
          <rect width="900" height="260" fill="url(#railGrid)" />

          {/* Track bed */}
          <polyline
            points={fullPath}
            fill="none"
            stroke="#CFC6B4"
            strokeWidth="12"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Remaining track */}
          {remainingPoints.length >= 2 && (
            <polyline
              points={remainingPoints.join(' ')}
              fill="none"
              stroke="#17365D"
              strokeWidth="3.5"
              strokeDasharray="8 6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Completed track */}
          {passedPoints.length >= 2 && (
            <polyline
              points={passedPoints.join(' ')}
              fill="none"
              stroke="#26734D"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {stops.map((stop) => {
            const isSelected = activeStop.code === stop.code;
            const isPassed = stop.state === 'passed';
            const isDest = stop.state === 'destination';
            const isNext = snapshot.nextStation?.code === stop.code;

            const fill = isPassed
              ? '#17365D'
              : isNext
              ? '#26734D'
              : isDest
              ? '#17365D'
              : '#FFFFFF';
            const stroke = isSelected ? '#E5B52B' : '#1A1D21';
            const labelY = stop.mapY > 130 ? stop.mapY - 22 : stop.mapY + 28;
            const subY = stop.mapY > 130 ? stop.mapY - 36 : stop.mapY + 42;

            return (
              <g
                key={stop.code}
                className="cursor-pointer"
                onClick={() => setSelectedStopCode(stop.code)}
                role="button"
                tabIndex={0}
                aria-label={`${stop.name} (${stop.code})`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedStopCode(stop.code);
                  }
                }}
              >
                <circle
                  cx={stop.mapX}
                  cy={stop.mapY}
                  r={isDest || isNext || isSelected ? 8.5 : 7}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isSelected ? '3' : '2'}
                />
                <text
                  x={stop.mapX}
                  y={labelY}
                  textAnchor="middle"
                  fill="#17365D"
                  fontSize="12"
                  fontWeight="700"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {stop.code}
                </text>
                <text
                  x={stop.mapX}
                  y={subY}
                  textAnchor="middle"
                  fill="#4F5863"
                  fontSize="10.5"
                  fontWeight="600"
                >
                  {stop.city}
                </text>
              </g>
            );
          })}

          {/* Crisp Signal-Yellow Train Marker */}
          <g transform={`translate(${trainX}, ${trainY})`}>
            <rect
              x="-11"
              y="-11"
              width="22"
              height="22"
              rx="2"
              fill="#E5B52B"
              stroke="#1A1D21"
              strokeWidth="2.5"
            />
            <circle cx="0" cy="0" r="4" fill="#17365D" />
          </g>
        </svg>
      </div>

      <div className="px-4 py-2.5 bg-white border-t border-[#CFC6B4] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <TrainFront className="h-4 w-4 text-[#17365D] shrink-0" />
          <span className="font-bold text-[#17365D]">
            {activeStop.name} ({activeStop.code})
          </span>
          <span className="text-[#4F5863]">· {activeStop.platform}</span>
        </div>
        <div className="flex items-center gap-4 font-mono text-[11px] tabular-nums text-[#252A30]">
          <span>Sched {activeStop.scheduledTime} IST</span>
          <span className="font-bold text-[#26734D]">Est. {activeStop.estimatedTime} IST</span>
          <span>{activeStop.distanceFromOriginKm} km</span>
        </div>
      </div>
    </div>
  );
}
