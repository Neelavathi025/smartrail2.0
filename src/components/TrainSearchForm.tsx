import { useEffect, useMemo, useRef, useState, FormEvent } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  Search,
  X,
} from 'lucide-react';
import {
  ALL_TRAVEL_CLASSES,
  CLASS_LABELS,
  formatDateDMY,
  getRelativeDate,
} from '../data/seedData';
import { SearchQuery, Station, TravelClass } from '../types/railway';

interface StationComboboxProps {
  id: string;
  label: string;
  value: string;
  stations: Station[];
  placeholder: string;
  onChange: (code: string) => void;
}

function StationCombobox({
  id,
  label,
  value,
  stations,
  placeholder,
  onChange,
}: StationComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedStation = useMemo(
    () => stations.find((s) => s.code === value),
    [stations, value]
  );

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return stations;
    return stations.filter(
      (s) =>
        s.name.toLowerCase().includes(trimmed) ||
        s.code.toLowerCase().includes(trimmed) ||
        s.city.toLowerCase().includes(trimmed) ||
        s.region.toLowerCase().includes(trimmed)
    );
  }, [stations, query]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleOpen = () => {
    setOpen(true);
    setQuery('');
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const handleSelect = (code: string) => {
    onChange(code);
    setOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
    }
  };

  return (
    <div ref={containerRef} className="relative" onKeyDown={handleKeyDown}>
      <label
        htmlFor={id}
        className="block font-display text-xs font-bold uppercase tracking-widest text-[#17365D] mb-1.5"
      >
        {label}
      </label>

      {!open ? (
        <button
          id={id}
          type="button"
          onClick={handleOpen}
          aria-haspopup="listbox"
          aria-expanded={open}
          className="w-full h-12 px-3 rounded-[2px] border-2 border-[#17365D]/30 bg-[#F9F7F2] hover:bg-white hover:border-[#17365D] focus:bg-white focus:border-[#17365D] text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
        >
          <span className="min-w-0 flex items-center gap-2.5 truncate">
            {selectedStation ? (
              <>
                <span className="station-sign px-2 py-0.5 text-xs rounded-[1px] shrink-0">
                  {selectedStation.code}
                </span>
                <span className="text-sm font-semibold text-[#252A30] truncate">
                  {selectedStation.name}
                </span>
              </>
            ) : (
              <span className="text-sm text-[#4F5863]">{placeholder}</span>
            )}
          </span>
          <ChevronDown className="h-4 w-4 text-[#17365D] shrink-0" />
        </button>
      ) : (
        <div className="relative">
          <Search className="h-4 w-4 text-[#17365D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            id={id}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-listbox`}
            aria-autocomplete="list"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Station name or code (e.g. SBC)"
            className="w-full h-12 pl-9 pr-9 rounded-[2px] border-2 border-[#17365D] bg-white text-sm font-medium text-[#252A30] placeholder:text-[#4F5863]/70 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear station search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#4F5863] hover:text-[#252A30] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {open && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          aria-label={`${label} options`}
          className="absolute left-0 right-0 mt-1 z-50 bg-white rounded-[2px] border-2 border-[#17365D] shadow-md max-h-64 overflow-y-auto divide-y divide-[#EAE4D6]"
        >
          <li>
            <button
              type="button"
              role="option"
              aria-selected={value === ''}
              onClick={() => handleSelect('')}
              className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                value === ''
                  ? 'bg-[#FCF4D9] text-[#17365D]'
                  : 'text-[#4F5863] hover:bg-[#F4F0E6]'
              }`}
            >
              <span>All Network Stations</span>
              <span className="font-mono text-[10px]">ALL</span>
            </button>
          </li>

          {filtered.length === 0 ? (
            <li className="px-3.5 py-4 text-xs text-[#4F5863] text-center">
              No station matched &ldquo;{query}&rdquo;.
            </li>
          ) : (
            filtered.map((station) => {
              const isSelected = station.code === value;
              return (
                <li key={station.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(station.code)}
                    className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#FCF4D9] text-[#252A30]'
                        : 'hover:bg-[#F4F0E6] text-[#252A30]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{station.name}</p>
                      <p className="text-[11px] text-[#4F5863] truncate">
                        {station.city} · {station.region}
                      </p>
                    </div>
                    <span className="station-sign px-2 py-0.5 text-xs rounded-[1px] shrink-0">
                      {station.code}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}

interface TrainSearchFormProps {
  stations: Station[];
  initialQuery: SearchQuery;
  onSearch: (query: SearchQuery) => void;
  variant?: 'hero' | 'compact';
  submitLabel?: string;
}

export function TrainSearchForm({
  stations,
  initialQuery,
  onSearch,
  variant = 'hero',
  submitLabel = 'Search Trains',
}: TrainSearchFormProps) {
  const [from, setFrom] = useState(initialQuery.from || 'SBC');
  const [to, setTo] = useState(initialQuery.to || 'MAS');
  const [date, setDate] = useState(initialQuery.date || getRelativeDate(2));
  const [passengers, setPassengers] = useState(initialQuery.passengers || 1);
  const [travelClass, setTravelClass] = useState<TravelClass | 'All'>(
    initialQuery.travelClass || 'All'
  );
  const [error, setError] = useState('');

  useEffect(() => {
    setFrom(initialQuery.from || '');
    setTo(initialQuery.to || '');
    setDate(initialQuery.date || getRelativeDate(2));
    setPassengers(initialQuery.passengers || 1);
    setTravelClass(initialQuery.travelClass || 'All');
  }, [
    initialQuery.from,
    initialQuery.to,
    initialQuery.date,
    initialQuery.passengers,
    initialQuery.travelClass,
  ]);

  const handleSwap = () => {
    const prevFrom = from;
    setFrom(to);
    setTo(prevFrom);
    setError('');
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (from && to && from === to) {
      setError('Source and destination stations must be different.');
      return;
    }
    setError('');
    onSearch({ from, to, date, passengers, travelClass });
  };

  const isHero = variant === 'hero';

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white rounded-[3px] border-2 border-[#17365D] text-left overflow-visible"
    >
      {/* Counter Header Strip */}
      <div className="bg-[#17365D] text-white px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-[#E5B52B]">
        <p className="font-display text-sm sm:text-base font-bold uppercase tracking-wider">
          Reservation &amp; Timetable Counter
        </p>
        <p className="font-mono text-[11px] text-[#E5B52B] tabular-nums uppercase">
          IST 24-Hr · Date DD-MM-YYYY
        </p>
      </div>

      <div className={isHero ? 'p-5 sm:p-6' : 'p-4 sm:p-5'}>
        {/* Row 1: Source, Distinct Signal-Yellow Swap Control, Destination */}
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3.5 items-end">
          <StationCombobox
            id={`from-${variant}`}
            label="From Station (Origin)"
            value={from}
            stations={stations}
            placeholder="Select source station"
            onChange={(code) => {
              setFrom(code);
              setError('');
            }}
          />

          <div className="flex justify-center md:pb-0.5">
            <button
              type="button"
              onClick={handleSwap}
              title="Swap source and destination stations"
              aria-label="Swap source and destination stations"
              className="h-11 px-3 rounded-[2px] border-2 border-[#1A1D21] bg-[#E5B52B] hover:bg-[#D4A620] text-[#1A1D21] font-display text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeftRight className="h-4 w-4" />
              <span className="md:sr-only">Swap</span>
            </button>
          </div>

          <StationCombobox
            id={`to-${variant}`}
            label="To Station (Destination)"
            value={to}
            stations={stations}
            placeholder="Select destination station"
            onChange={(code) => {
              setTo(code);
              setError('');
            }}
          />
        </div>

        {/* Row 2: Journey Date, Passengers, Travel Class, Bold Search Action */}
        <div className="mt-4 pt-4 ticket-seam grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
          <div>
            <label
              htmlFor={`date-${variant}`}
              className="flex items-center justify-between gap-1.5 font-display text-xs font-bold uppercase tracking-widest text-[#17365D] mb-1.5"
            >
              <span>Journey Date</span>
              <span className="font-mono text-[11px] font-semibold text-[#26734D] tabular-nums">
                {formatDateDMY(date)}
              </span>
            </label>
            <input
              id={`date-${variant}`}
              type="date"
              value={date}
              min={getRelativeDate(0)}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-12 px-3 rounded-[2px] border-2 border-[#17365D]/30 bg-[#F9F7F2] text-sm font-semibold text-[#252A30] tabular-nums focus:bg-white focus:border-[#17365D] transition-colors"
            />
          </div>

          <div>
            <label
              htmlFor={`pax-${variant}`}
              className="block font-display text-xs font-bold uppercase tracking-widest text-[#17365D] mb-1.5"
            >
              Passengers
            </label>
            <select
              id={`pax-${variant}`}
              value={passengers}
              onChange={(e) => setPassengers(Number(e.target.value))}
              className="w-full h-12 px-3 rounded-[2px] border-2 border-[#17365D]/30 bg-[#F9F7F2] text-sm font-semibold text-[#252A30] tabular-nums focus:bg-white focus:border-[#17365D] transition-colors"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'Passenger' : 'Passengers'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={`class-${variant}`}
              className="block font-display text-xs font-bold uppercase tracking-widest text-[#17365D] mb-1.5"
            >
              Travel Class
            </label>
            <select
              id={`class-${variant}`}
              value={travelClass}
              onChange={(e) => setTravelClass(e.target.value as TravelClass | 'All')}
              className="w-full h-12 px-3 rounded-[2px] border-2 border-[#17365D]/30 bg-[#F9F7F2] text-sm font-semibold text-[#252A30] focus:bg-white focus:border-[#17365D] transition-colors"
            >
              <option value="All">All Classes</option>
              {ALL_TRAVEL_CLASSES.map((c) => (
                <option key={c} value={c}>
                  {CLASS_LABELS[c]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <button
              type="submit"
              className="w-full h-12 px-5 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] text-white font-display text-base font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-2 border-[#1C573A]"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span>{submitLabel}</span>
            </button>
          </div>
        </div>

        {error && (
          <p className="mt-3 text-xs font-semibold text-[#9B2C2C]" role="alert">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
