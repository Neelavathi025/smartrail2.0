import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALL_TRAVEL_CLASSES,
  CLASS_LABELS,
  formatCurrency,
  formatDateDMY,
  formatDuration,
} from '../../data/seedData';
import {
  AdminCancellationRecord,
  BookingStatus,
  ManagedRouteStop,
  ManagedTrainSchedule,
  PassengerBooking,
  Station,
  Train,
  TrainClassOption,
  TravelClass,
} from '../../types/railway';
import { StatusLabel } from '../ui/StatusLabel';

/* -------------------------------------------------------------------------- */
/*  Route & Schedule Editor                                                   */
/* -------------------------------------------------------------------------- */

interface RouteScheduleEditorProps {
  trains: Train[];
  stations: Station[];
  schedules: ManagedTrainSchedule[];
  saving: boolean;
  onSaveSchedule: (
    trainNumber: string,
    payload: { operatingDays: string; stops: ManagedRouteStop[] }
  ) => Promise<void>;
}

export function RouteScheduleEditor({
  trains,
  stations,
  schedules,
  saving,
  onSaveSchedule,
}: RouteScheduleEditorProps) {
  const [selectedTrainNum, setSelectedTrainNum] = useState<string>(trains[0]?.number || '');
  const [operatingDays, setOperatingDays] = useState<string>('Daily');
  const [stops, setStops] = useState<ManagedRouteStop[]>([]);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!selectedTrainNum && trains[0]) {
      setSelectedTrainNum(trains[0].number);
    } else if (selectedTrainNum && !trains.some((t) => t.number === selectedTrainNum)) {
      setSelectedTrainNum(trains[0]?.number || '');
    }
  }, [trains, selectedTrainNum]);

  const activeTrain = useMemo(
    () => trains.find((t) => t.number === selectedTrainNum) || null,
    [trains, selectedTrainNum]
  );

  useEffect(() => {
    if (!activeTrain) {
      setStops([]);
      return;
    }
    const existing = schedules.find((s) => s.trainNumber === activeTrain.number);
    if (existing && existing.stops.length >= 2) {
      setOperatingDays(existing.operatingDays || activeTrain.daysOfOperation);
      setStops(existing.stops.map((st) => ({ ...st })));
    } else {
      setOperatingDays(activeTrain.daysOfOperation);
      setStops([
        {
          stationCode: activeTrain.originCode,
          arrivalTime: 'Origin',
          departureTime: activeTrain.departureTime,
          haltMinutes: 0,
          distanceKm: 0,
          platform: 'Platform 1',
        },
        {
          stationCode: activeTrain.destinationCode,
          arrivalTime: activeTrain.arrivalTime,
          departureTime: 'Terminus',
          haltMinutes: 0,
          distanceKm: activeTrain.distanceKm,
          platform: 'Platform 2',
        },
      ]);
    }
    setLocalError('');
  }, [activeTrain, schedules]);

  const updateStop = (index: number, patch: Partial<ManagedRouteStop>) => {
    setStops((prev) => prev.map((s, idx) => (idx === index ? { ...s, ...patch } : s)));
  };

  const addIntermediateStop = () => {
    const used = new Set(stops.map((s) => s.stationCode));
    const candidate = stations.find((st) => !used.has(st.code)) || stations[0];
    if (!candidate) return;
    setStops((prev) => {
      if (prev.length < 2) return prev;
      const insertAt = prev.length - 1;
      const prevStop = prev[insertAt - 1];
      const nextStop = prev[insertAt];
      const midDist = Math.max(
        prevStop.distanceKm + 10,
        Math.round((prevStop.distanceKm + nextStop.distanceKm) / 2)
      );
      const inserted: ManagedRouteStop = {
        stationCode: candidate.code,
        arrivalTime: '10:00',
        departureTime: '10:05',
        haltMinutes: 5,
        distanceKm: midDist,
        platform: 'Platform 2',
      };
      return [...prev.slice(0, insertAt), inserted, ...prev.slice(insertAt)];
    });
  };

  const removeStop = (index: number) => {
    if (stops.length <= 2) {
      setLocalError('A route schedule must contain at least origin and destination stations.');
      return;
    }
    setLocalError('');
    setStops((prev) => {
      const next = prev.filter((_, idx) => idx !== index);
      return next.map((s, idx) => ({
        ...s,
        arrivalTime: idx === 0 ? 'Origin' : s.arrivalTime === 'Origin' ? '06:00' : s.arrivalTime,
        departureTime:
          idx === next.length - 1
            ? 'Terminus'
            : s.departureTime === 'Terminus'
            ? '06:05'
            : s.departureTime,
      }));
    });
  };

  const moveStop = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= stops.length) return;
    setStops((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy.map((s, idx) => ({
        ...s,
        arrivalTime: idx === 0 ? 'Origin' : s.arrivalTime === 'Origin' ? '08:00' : s.arrivalTime,
        departureTime:
          idx === copy.length - 1
            ? 'Terminus'
            : s.departureTime === 'Terminus'
            ? '08:05'
            : s.departureTime,
      }));
    });
  };

  const handleSave = async () => {
    if (!activeTrain) return;
    const seen = new Set<string>();
    for (let i = 0; i < stops.length; i++) {
      const st = stops[i];
      if (seen.has(st.stationCode)) {
        setLocalError(`Duplicate station ${st.stationCode} detected in the route sequence.`);
        return;
      }
      seen.add(st.stationCode);
      if (i > 0 && st.distanceKm <= stops[i - 1].distanceKm) {
        setLocalError(
          `Stop ${i + 1} (${st.stationCode}) distance must exceed ${stops[i - 1].distanceKm} km.`
        );
        return;
      }
    }
    setLocalError('');
    await onSaveSchedule(activeTrain.number, {
      operatingDays: operatingDays.trim() || 'Daily',
      stops,
    });
  };

  if (trains.length === 0) {
    return (
      <div className="bg-white rounded-[2px] border border-[#BFB59E] p-10 text-center text-sm text-[#4F5863]">
        No registered trains available to configure schedules.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-board text-3xl font-bold uppercase tracking-[0.02em] text-[#17365D]">
            Routes &amp; Schedule Manager
          </h1>
          <p className="text-sm text-[#4F5863] mt-1">
            Configure intermediate halts, 24-hour IST timings, stop durations, and operating days. Saved schedules immediately sync to passenger &amp; connecting search.
          </p>
        </div>
        <div className="w-full md:w-80">
          <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
            Select Train Service
          </label>
          <select
            value={selectedTrainNum}
            onChange={(e) => setSelectedTrainNum(e.target.value)}
            className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-white text-sm font-semibold text-[#17365D] focus:border-[#17365D]"
          >
            {trains.map((t) => (
              <option key={t.id} value={t.number}>
                {t.number} · {t.name} ({t.originCode} → {t.destinationCode})
              </option>
            ))}
          </select>
        </div>
      </div>

      {activeTrain && (
        <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
          <div className="px-5 py-4 bg-[#F9F7F2] border-b border-[#CFC6B4] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="station-sign px-2.5 py-1 text-xs">{activeTrain.number}</span>
              <div>
                <p className="font-board text-xl font-bold uppercase tracking-[0.03em] text-[#17365D]">
                  {activeTrain.name}
                </p>
                <p className="text-xs text-[#4F5863]">
                  Current Duration: {formatDuration(activeTrain.durationMinutes)} · {activeTrain.stops} stops · {activeTrain.distanceKm} km
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#4F5863] mb-1">
                  Operating Days
                </label>
                <input
                  type="text"
                  value={operatingDays}
                  onChange={(e) => setOperatingDays(e.target.value)}
                  placeholder="Daily or Mon, Wed, Fri"
                  className="h-9 px-3 w-48 rounded-[2px] border border-[#BFB59E] bg-white text-xs font-semibold text-[#252A30]"
                />
              </div>
              <button
                type="button"
                onClick={addIntermediateStop}
                className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[2px] border border-[#17365D] bg-white hover:bg-[#EAE4D6] text-[#17365D] font-board text-xs font-bold uppercase tracking-[0.05em] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Intermediate Stop
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="h-9 inline-flex items-center gap-1.5 px-4 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] disabled:opacity-60 text-white font-board text-xs font-bold uppercase tracking-[0.06em] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save Schedule'}
              </button>
            </div>
          </div>

          {localError && (
            <div className="px-5 py-2.5 bg-[#FDF1F0] border-b border-[#E6B8B3] text-xs font-semibold text-[#9E2A2B]">
              {localError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#252A30] border-b-2 border-[#E5B52B] font-board text-xs font-bold uppercase tracking-[0.06em] text-[#E5B52B]">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Station</th>
                  <th className="py-3 px-4">Arrival (IST)</th>
                  <th className="py-3 px-4">Departure (IST)</th>
                  <th className="py-3 px-4">Halt (min)</th>
                  <th className="py-3 px-4">Distance (km)</th>
                  <th className="py-3 px-4">Platform</th>
                  <th className="py-3 px-4 text-right">Order / Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4D6] text-sm">
                {stops.map((stop, idx) => {
                  const isFirst = idx === 0;
                  const isLast = idx === stops.length - 1;
                  return (
                    <tr key={`${stop.stationCode}-${idx}`} className="hover:bg-[#F9F7F2]">
                      <td className="py-3 px-4 font-mono text-xs font-bold text-[#17365D] tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-4 min-w-[200px]">
                        <select
                          aria-label={`Stop ${idx + 1} station`}
                          value={stop.stationCode}
                          onChange={(e) => updateStop(idx, { stationCode: e.target.value })}
                          className="w-full h-8 px-2 rounded-[2px] border border-[#BFB59E] bg-white text-xs font-semibold text-[#17365D]"
                        >
                          {stations.map((st) => (
                            <option key={st.id} value={st.code}>
                              {st.code} — {st.city} ({st.name})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        {isFirst ? (
                          <span className="font-mono text-xs text-[#4F5863] uppercase">Origin</span>
                        ) : (
                          <input
                            type="time"
                            value={stop.arrivalTime}
                            onChange={(e) => updateStop(idx, { arrivalTime: e.target.value })}
                            className="h-8 px-2 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] font-mono text-xs tabular-nums"
                          />
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {isLast ? (
                          <span className="font-mono text-xs text-[#4F5863] uppercase">
                            Terminus
                          </span>
                        ) : (
                          <input
                            type="time"
                            value={stop.departureTime}
                            onChange={(e) => updateStop(idx, { departureTime: e.target.value })}
                            className="h-8 px-2 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] font-mono text-xs tabular-nums"
                          />
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          min={0}
                          max={180}
                          value={stop.haltMinutes}
                          onChange={(e) =>
                            updateStop(idx, { haltMinutes: Math.max(0, Number(e.target.value)) })
                          }
                          className="w-20 h-8 px-2 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] font-mono text-xs tabular-nums"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          min={0}
                          max={6000}
                          value={stop.distanceKm}
                          onChange={(e) =>
                            updateStop(idx, { distanceKm: Math.max(0, Number(e.target.value)) })
                          }
                          className="w-24 h-8 px-2 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] font-mono text-xs tabular-nums"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          value={stop.platform}
                          onChange={(e) => updateStop(idx, { platform: e.target.value })}
                          className="w-28 h-8 px-2 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-xs"
                        />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isFirst}
                            onClick={() => moveStop(idx, -1)}
                            className="p-1.5 rounded-[2px] border border-[#CFC6B4] bg-white hover:bg-[#EAE4D6] disabled:opacity-40 cursor-pointer"
                            aria-label="Move stop up"
                          >
                            <ArrowUp className="h-3.5 w-3.5 text-[#17365D]" />
                          </button>
                          <button
                            type="button"
                            disabled={isLast}
                            onClick={() => moveStop(idx, 1)}
                            className="p-1.5 rounded-[2px] border border-[#CFC6B4] bg-white hover:bg-[#EAE4D6] disabled:opacity-40 cursor-pointer"
                            aria-label="Move stop down"
                          >
                            <ArrowDown className="h-3.5 w-3.5 text-[#17365D]" />
                          </button>
                          <button
                            type="button"
                            disabled={stops.length <= 2}
                            onClick={() => removeStop(idx)}
                            className="p-1.5 rounded-[2px] border border-[#E6B8B3] bg-white hover:bg-[#FDF1F0] disabled:opacity-40 cursor-pointer"
                            aria-label="Remove stop"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[#9E2A2B]" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Coach & Seat Inventory Manager (all 7 classes)                            */
/* -------------------------------------------------------------------------- */

const DEFAULT_CLASS_META: Record<
  TravelClass,
  { prefix: string; capacity: number; fare: number }
> = {
  SL: { prefix: 'S1', capacity: 72, fare: 380 },
  '3A': { prefix: 'B1', capacity: 64, fare: 980 },
  '2A': { prefix: 'A1', capacity: 48, fare: 1450 },
  '1A': { prefix: 'H1', capacity: 24, fare: 2450 },
  CC: { prefix: 'C1', capacity: 78, fare: 640 },
  EC: { prefix: 'E1', capacity: 52, fare: 1280 },
  '2S': { prefix: 'D1', capacity: 108, fare: 165 },
};

interface CoachRowState {
  classType: TravelClass;
  enabled: boolean;
  coachPrefix: string;
  capacity: number;
  availableSeats: number;
  fare: number;
}

interface CoachInventoryManagerProps {
  trains: Train[];
  saving: boolean;
  onSaveCoaches: (trainId: string, classes: TrainClassOption[]) => Promise<void>;
}

export function CoachInventoryManager({
  trains,
  saving,
  onSaveCoaches,
}: CoachInventoryManagerProps) {
  const [selectedTrainId, setSelectedTrainId] = useState<string>(trains[0]?.id || '');
  const [rows, setRows] = useState<CoachRowState[]>([]);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!selectedTrainId && trains[0]) {
      setSelectedTrainId(trains[0].id);
    } else if (selectedTrainId && !trains.some((t) => t.id === selectedTrainId)) {
      setSelectedTrainId(trains[0]?.id || '');
    }
  }, [trains, selectedTrainId]);

  const activeTrain = useMemo(
    () => trains.find((t) => t.id === selectedTrainId) || null,
    [trains, selectedTrainId]
  );

  useEffect(() => {
    if (!activeTrain) {
      setRows([]);
      return;
    }
    const existingMap = new Map(activeTrain.classes.map((c) => [c.classType, c]));
    setRows(
      ALL_TRAVEL_CLASSES.map((cls) => {
        const found = existingMap.get(cls);
        const defaults = DEFAULT_CLASS_META[cls];
        return {
          classType: cls,
          enabled: Boolean(found),
          coachPrefix: found?.coachPrefix || defaults.prefix,
          capacity: found?.capacity ?? Math.max(found?.availableSeats ?? 0, defaults.capacity),
          availableSeats: found?.availableSeats ?? 0,
          fare: found?.fare ?? defaults.fare,
        };
      })
    );
    setLocalError('');
  }, [activeTrain]);

  const updateRow = (cls: TravelClass, patch: Partial<CoachRowState>) => {
    setRows((prev) => prev.map((r) => (r.classType === cls ? { ...r, ...patch } : r)));
  };

  const handleSave = async () => {
    if (!activeTrain) return;
    const enabled = rows.filter((r) => r.enabled);
    if (enabled.length === 0) {
      setLocalError('Enable at least one travel class for this train.');
      return;
    }

    const payload: TrainClassOption[] = [];
    for (const r of enabled) {
      if (!Number.isInteger(r.capacity) || r.capacity < 1 || r.capacity > 2000) {
        setLocalError(`${r.classType}: coach capacity must be a whole number between 1 and 2000.`);
        return;
      }
      if (!Number.isInteger(r.availableSeats) || r.availableSeats < 0) {
        setLocalError(`${r.classType}: available seats cannot be negative.`);
        return;
      }
      if (r.availableSeats > r.capacity) {
        setLocalError(
          `${r.classType}: available seats (${r.availableSeats}) cannot exceed capacity (${r.capacity}).`
        );
        return;
      }
      if (!Number.isFinite(r.fare) || r.fare < 10 || r.fare > 50000) {
        setLocalError(`${r.classType}: fare must be between ₹10 and ₹50,000.`);
        return;
      }
      const category =
        r.availableSeats >= 12 ? 'AVL' : r.availableSeats > 0 ? 'RAC' : 'WL';
      const label =
        r.availableSeats >= 12
          ? `AVL ${r.availableSeats}`
          : r.availableSeats > 0
          ? `RAC ${r.availableSeats}`
          : 'WL 4';
      payload.push({
        classType: r.classType,
        coachPrefix: (r.coachPrefix || r.classType).trim().toUpperCase().slice(0, 6),
        capacity: r.capacity,
        availableSeats: r.availableSeats,
        fare: Math.round(r.fare),
        availabilityCategory: category,
        availabilityLabel: label,
      });
    }
    setLocalError('');
    await onSaveCoaches(activeTrain.id, payload);
  };

  if (trains.length === 0) {
    return (
      <div className="bg-white rounded-[2px] border border-[#BFB59E] p-10 text-center text-sm text-[#4F5863]">
        No trains found. Add a train before configuring coaches and seat inventory.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-board text-3xl font-bold uppercase tracking-[0.02em] text-[#17365D]">
            Coach &amp; Seat Inventory
          </h1>
          <p className="text-sm text-[#4F5863] mt-1">
            Manage SL, 3A, 2A, 1A, CC, EC, and 2S capacities, fares, and available seats. Negative counts or seats exceeding capacity are rejected.
          </p>
        </div>
        <div className="w-full md:w-80">
          <label className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1">
            Select Train Service
          </label>
          <select
            value={selectedTrainId}
            onChange={(e) => setSelectedTrainId(e.target.value)}
            className="w-full h-10 px-3 rounded-[2px] border border-[#BFB59E] bg-white text-sm font-semibold text-[#17365D] focus:border-[#17365D]"
          >
            {trains.map((t) => (
              <option key={t.id} value={t.id}>
                {t.number} · {t.name} ({t.classes.length} classes)
              </option>
            ))}
          </select>
        </div>
      </div>

      {activeTrain && (
        <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
          <div className="px-5 py-4 bg-[#F9F7F2] border-b border-[#CFC6B4] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="station-sign px-2.5 py-1 text-xs">{activeTrain.number}</span>
              <div>
                <p className="font-board text-xl font-bold uppercase tracking-[0.03em] text-[#17365D]">
                  {activeTrain.name}
                </p>
                <p className="text-xs text-[#4F5863]">
                  {activeTrain.originCode} → {activeTrain.destinationCode} · {activeTrain.type}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="h-9 inline-flex items-center gap-1.5 px-4 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] disabled:opacity-60 text-white font-board text-xs font-bold uppercase tracking-[0.06em] cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Coach Inventory'}
            </button>
          </div>

          {localError && (
            <div className="px-5 py-2.5 bg-[#FDF1F0] border-b border-[#E6B8B3] text-xs font-semibold text-[#9E2A2B]">
              {localError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#252A30] border-b-2 border-[#E5B52B] font-board text-xs font-bold uppercase tracking-[0.06em] text-[#E5B52B]">
                  <th className="py-3 px-4">Enable</th>
                  <th className="py-3 px-4">Travel Class</th>
                  <th className="py-3 px-4">Coach Prefix</th>
                  <th className="py-3 px-4">Capacity</th>
                  <th className="py-3 px-4">Available Seats</th>
                  <th className="py-3 px-4">Fare (₹ INR)</th>
                  <th className="py-3 px-4">Preview</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4D6] text-sm">
                {rows.map((r) => {
                  const preview = !r.enabled
                    ? 'Disabled'
                    : r.availableSeats > r.capacity || r.availableSeats < 0
                    ? 'Invalid'
                    : r.availableSeats >= 12
                    ? `AVL ${r.availableSeats}`
                    : r.availableSeats > 0
                    ? `RAC ${r.availableSeats}`
                    : 'WL 4';
                  return (
                    <tr
                      key={r.classType}
                      className={r.enabled ? 'bg-white hover:bg-[#F9F7F2]' : 'bg-[#F9F7F2]/60 opacity-75'}
                    >
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          aria-label={`Enable class ${r.classType}`}
                          checked={r.enabled}
                          onChange={(e) => updateRow(r.classType, { enabled: e.target.checked })}
                          className="h-4 w-4 accent-[#17365D] cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-mono text-xs font-bold text-[#17365D] mr-2">
                          {r.classType}
                        </span>
                        <span className="text-xs text-[#4F5863]">{CLASS_LABELS[r.classType]}</span>
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          disabled={!r.enabled}
                          maxLength={6}
                          value={r.coachPrefix}
                          onChange={(e) =>
                            updateRow(r.classType, { coachPrefix: e.target.value.toUpperCase() })
                          }
                          className="w-20 h-8 px-2 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] disabled:bg-[#EAE4D6] font-mono text-xs font-bold"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          disabled={!r.enabled}
                          min={1}
                          max={2000}
                          value={r.capacity}
                          onChange={(e) =>
                            updateRow(r.classType, { capacity: Number(e.target.value) })
                          }
                          className="w-24 h-8 px-2 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] disabled:bg-[#EAE4D6] font-mono text-xs tabular-nums"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          disabled={!r.enabled}
                          min={0}
                          max={r.capacity}
                          value={r.availableSeats}
                          onChange={(e) =>
                            updateRow(r.classType, { availableSeats: Number(e.target.value) })
                          }
                          className="w-24 h-8 px-2 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] disabled:bg-[#EAE4D6] font-mono text-xs tabular-nums"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          disabled={!r.enabled}
                          min={10}
                          max={50000}
                          value={r.fare}
                          onChange={(e) => updateRow(r.classType, { fare: Number(e.target.value) })}
                          className="w-28 h-8 px-2 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] disabled:bg-[#EAE4D6] font-mono text-xs tabular-nums"
                        />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-[2px] border font-mono text-[11px] font-bold ${
                            !r.enabled
                              ? 'bg-[#EAE4D6] border-[#BFB59E] text-[#4F5863]'
                              : preview === 'Invalid'
                              ? 'bg-[#FDF1F0] border-[#9E2A2B] text-[#9E2A2B]'
                              : r.availableSeats >= 12
                              ? 'bg-[#E6F2EB] border-[#26734D] text-[#1C573A]'
                              : r.availableSeats > 0
                              ? 'bg-[#FCF4D9] border-[#E5B52B] text-[#8C6300]'
                              : 'bg-[#FDF1F0] border-[#E6B8B3] text-[#9E2A2B]'
                          }`}
                        >
                          {preview}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Bookings & Cancellation Records Panel                                     */
/* -------------------------------------------------------------------------- */

interface AdminBookingsPanelProps {
  bookings: PassengerBooking[];
  cancellations: AdminCancellationRecord[];
  onUpdateBookingStatus: (bookingId: string, status: BookingStatus) => Promise<void>;
}

export function AdminBookingsPanel({
  bookings,
  cancellations,
  onUpdateBookingStatus,
}: AdminBookingsPanelProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<BookingStatus | 'All'>('All');
  const [inspecting, setInspecting] = useState<PassengerBooking | null>(null);

  const filteredBookings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return bookings.filter((b) => {
      if (statusFilter !== 'All' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.pnr.toLowerCase().includes(q) ||
        b.passengerName.toLowerCase().includes(q) ||
        b.passengerEmail.toLowerCase().includes(q) ||
        b.trainNumber.toLowerCase().includes(q) ||
        b.trainName.toLowerCase().includes(q)
      );
    });
  }, [bookings, statusFilter, searchTerm]);

  return (
    <div className="space-y-8">
      <div className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="font-board text-3xl font-bold uppercase tracking-[0.02em] text-[#17365D]">
              Bookings &amp; PNR Management
            </h1>
            <p className="text-sm text-[#4F5863] mt-1">
              Search reservations by 10-digit PNR, passenger, or train number and manage booking statuses.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-[#4F5863] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search PNR, passenger, train"
                className="h-9 pl-9 pr-3 rounded-[2px] border border-[#BFB59E] bg-white text-xs text-[#252A30] focus:border-[#17365D]"
              />
            </div>
            <select
              aria-label="Filter bookings by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as BookingStatus | 'All')}
              className="h-9 px-2.5 rounded-[2px] border border-[#BFB59E] bg-white text-xs font-semibold text-[#17365D]"
            >
              <option value="All">All Statuses</option>
              <option value="Confirmed">Confirmed</option>
              <option value="RAC">RAC</option>
              <option value="Waitlisted">Waitlisted</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>
        </div>

        <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#252A30] border-b-2 border-[#E5B52B] font-board text-xs font-bold uppercase tracking-[0.06em] text-[#E5B52B]">
                  <th className="py-3 px-4">PNR</th>
                  <th className="py-3 px-4">Passenger</th>
                  <th className="py-3 px-4">Train &amp; Route</th>
                  <th className="py-3 px-4">Journey Date</th>
                  <th className="py-3 px-4 text-right">Fare</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4D6] text-sm">
                {filteredBookings.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[#4F5863]">
                      No bookings matched your current search or status filter.
                    </td>
                  </tr>
                ) : (
                  filteredBookings.map((b) => (
                    <tr key={b.id} className="hover:bg-[#F9F7F2]">
                      <td className="py-3 px-4 font-mono text-xs font-bold text-[#17365D] whitespace-nowrap">
                        {b.pnr}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#17365D]">{b.passengerName}</p>
                        <p className="text-xs text-[#4F5863]">{b.passengerEmail}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#252A30] whitespace-nowrap">
                        <span className="font-mono font-bold text-[#17365D]">{b.trainNumber}</span>{' '}
                        · {b.originCode} → {b.destinationCode}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[#252A30] tabular-nums whitespace-nowrap">
                        {formatDateDMY(b.journeyDate)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-bold text-[#17365D] tabular-nums whitespace-nowrap">
                        {formatCurrency(b.totalFare)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusLabel status={b.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setInspecting(b)}
                            className="h-8 px-2.5 inline-flex items-center gap-1 rounded-[2px] border border-[#17365D] bg-white hover:bg-[#EAE4D6] text-xs font-semibold text-[#17365D] cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Details
                          </button>
                          <select
                            aria-label={`Change status for booking ${b.pnr}`}
                            value={b.status}
                            onChange={(e) =>
                              onUpdateBookingStatus(b.id, e.target.value as BookingStatus)
                            }
                            className="h-8 px-2 rounded-[2px] border border-[#BFB59E] text-xs font-semibold text-[#17365D] bg-white focus:border-[#17365D]"
                          >
                            <option value="Confirmed">Confirmed</option>
                            <option value="RAC">RAC</option>
                            <option value="Waitlisted">Waitlisted</option>
                            <option value="Completed">Completed</option>
                            <option value="Cancelled">Cancelled</option>
                          </select>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Cancellation Records Table */}
      <section className="space-y-3">
        <div>
          <h2 className="font-board text-2xl font-bold uppercase tracking-[0.02em] text-[#17365D]">
            Cancellation Records
          </h2>
          <p className="text-xs text-[#4F5863]">
            Simulated cancellation charges and refund estimates recorded against passenger PNRs.
          </p>
        </div>

        <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#252A30] border-b-2 border-[#E5B52B] font-board text-xs font-bold uppercase tracking-[0.06em] text-[#E5B52B]">
                  <th className="py-3 px-4">PNR</th>
                  <th className="py-3 px-4">Train</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4 text-right">Original Fare</th>
                  <th className="py-3 px-4 text-right">Charge</th>
                  <th className="py-3 px-4 text-right">Est. Refund</th>
                  <th className="py-3 px-4">Cancelled By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4D6] text-xs">
                {cancellations.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-sm text-[#4F5863]">
                      No cancellation records recorded in the database yet.
                    </td>
                  </tr>
                ) : (
                  cancellations.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F9F7F2]">
                      <td className="py-3 px-4 font-mono font-bold text-[#17365D] whitespace-nowrap">
                        {c.pnr}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-[#252A30]">
                        {c.trainNumber} · {c.trainName}
                      </td>
                      <td className="py-3 px-4 text-[#4F5863] max-w-[240px] truncate">
                        {c.reason}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatCurrency(c.totalFare)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#9E2A2B] tabular-nums">
                        {formatCurrency(c.cancellationCharge)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#26734D] tabular-nums">
                        {formatCurrency(c.estimatedRefund)}
                      </td>
                      <td className="py-3 px-4 text-[#4F5863] whitespace-nowrap">
                        {c.cancelledBy}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Booking Inspection Modal */}
      {inspecting && (
        <div
          className="fixed inset-0 z-50 bg-[#102642]/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-[2px] border-2 border-[#17365D] max-w-lg w-full overflow-hidden">
            <div className="bg-[#17365D] border-b-[3px] border-[#E5B52B] px-5 py-4 flex items-center justify-between text-white">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#E5B52B]">
                  Reservation Record
                </p>
                <h3 className="font-board text-xl font-bold uppercase tracking-[0.04em]">
                  PNR {inspecting.pnr}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="p-1.5 rounded-[2px] text-[#EAE4D6] hover:bg-white/10 cursor-pointer"
                aria-label="Close booking details"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <div className="flex items-center justify-between border-b border-[#EAE4D6] pb-3">
                <div>
                  <p className="font-bold text-[#17365D]">{inspecting.passengerName}</p>
                  <p className="text-xs text-[#4F5863]">{inspecting.passengerEmail}</p>
                </div>
                <StatusLabel status={inspecting.status} />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-2.5 bg-[#F9F7F2] border border-[#EAE4D6] rounded-[2px]">
                  <p className="font-mono text-[10px] uppercase text-[#4F5863]">Train</p>
                  <p className="font-semibold text-[#17365D] mt-0.5">
                    {inspecting.trainNumber} · {inspecting.trainName}
                  </p>
                </div>
                <div className="p-2.5 bg-[#F9F7F2] border border-[#EAE4D6] rounded-[2px]">
                  <p className="font-mono text-[10px] uppercase text-[#4F5863]">Route</p>
                  <p className="font-mono font-bold text-[#17365D] mt-0.5">
                    {inspecting.originCode} → {inspecting.destinationCode}
                  </p>
                </div>
                <div className="p-2.5 bg-[#F9F7F2] border border-[#EAE4D6] rounded-[2px]">
                  <p className="font-mono text-[10px] uppercase text-[#4F5863]">Journey Date</p>
                  <p className="font-mono font-semibold text-[#252A30] mt-0.5">
                    {formatDateDMY(inspecting.journeyDate)}
                  </p>
                </div>
                <div className="p-2.5 bg-[#F9F7F2] border border-[#EAE4D6] rounded-[2px]">
                  <p className="font-mono text-[10px] uppercase text-[#4F5863]">Coach / Class</p>
                  <p className="font-mono font-semibold text-[#252A30] mt-0.5">
                    {inspecting.classType} · {inspecting.coach}
                  </p>
                </div>
                <div className="p-2.5 bg-[#F9F7F2] border border-[#EAE4D6] rounded-[2px] col-span-2">
                  <p className="font-mono text-[10px] uppercase text-[#4F5863]">Seats Allocated</p>
                  <p className="font-mono font-semibold text-[#252A30] mt-0.5">
                    {inspecting.seats}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#EAE4D6]">
                <span className="text-xs text-[#4F5863]">
                  Quota: <strong className="font-mono text-[#17365D]">{inspecting.quota}</strong> ·{' '}
                  {inspecting.passengers} passenger(s)
                </span>
                <span className="font-board text-2xl font-bold text-[#17365D] tabular-nums">
                  {formatCurrency(inspecting.totalFare)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
