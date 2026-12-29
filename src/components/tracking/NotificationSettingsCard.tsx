import { Bell, BellOff, Check, ShieldCheck } from 'lucide-react';
import {
  AlertThreshold,
  NotificationPreference,
  TriggeredStopAlert,
} from '../../services/trackingEngine';

interface NotificationSettingsCardProps {
  preference: NotificationPreference;
  alerts: TriggeredStopAlert[];
  onChangePreference: (next: NotificationPreference) => void;
  onMarkAlertRead: (alertId: string) => void;
  onResetAlerts: () => void;
}

const THRESHOLD_OPTIONS: {
  key: AlertThreshold;
  label: string;
  description: string;
}[] = [
  {
    key: '60',
    label: '60 minutes before arrival',
    description: 'Early reminder to wrap up work or meals.',
  },
  {
    key: '30',
    label: '30 minutes before arrival',
    description: 'Mid-approach alert with platform and remaining distance.',
  },
  {
    key: '10',
    label: '10 minutes before arrival',
    description: 'Final notice to gather luggage before alighting.',
  },
  {
    key: 'arrived',
    label: 'When train reaches destination',
    description: 'Arrival notice with terminal platform number.',
  },
];

export function NotificationSettingsCard({
  preference,
  alerts,
  onChangePreference,
  onMarkAlertRead,
  onResetAlerts,
}: NotificationSettingsCardProps) {
  const toggleMaster = () => {
    onChangePreference({ ...preference, enabled: !preference.enabled });
  };

  const toggleThreshold = (key: AlertThreshold) => {
    onChangePreference({
      ...preference,
      alerts: {
        ...preference.alerts,
        [key]: !preference.alerts[key],
      },
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-7 bg-white border-2 border-[#BFB59E] rounded-[2px] p-5 space-y-4">
        <div className="flex items-start justify-between gap-4 pb-3 border-b-2 border-[#17365D]">
          <div>
            <h3 className="font-display text-xl font-bold uppercase text-[#17365D]">
              Smart Stop Alert Settings
            </h3>
            <p className="text-xs text-[#4F5863] mt-0.5">
              Customize automatic destination reminders. Duplicate alerts are suppressed.
            </p>
          </div>
          <button
            type="button"
            onClick={toggleMaster}
            aria-pressed={preference.enabled}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] font-display text-xs font-bold uppercase tracking-wider whitespace-nowrap shrink-0 cursor-pointer border ${
              preference.enabled
                ? 'bg-[#26734D] text-white border-[#1C573A]'
                : 'bg-[#EAE4D6] text-[#252A30] border-[#BFB59E]'
            }`}
          >
            {preference.enabled ? (
              <>
                <Bell className="h-3.5 w-3.5" />
                <span>Alerts On</span>
              </>
            ) : (
              <>
                <BellOff className="h-3.5 w-3.5" />
                <span>Alerts Off</span>
              </>
            )}
          </button>
        </div>

        <div className="divide-y divide-[#EAE4D6]">
          {THRESHOLD_OPTIONS.map((opt) => {
            const checked = preference.enabled && preference.alerts[opt.key];
            return (
              <label
                key={opt.key}
                className={`py-3 flex items-center justify-between gap-4 ${
                  preference.enabled ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'
                }`}
              >
                <div>
                  <p className="text-sm font-semibold text-[#252A30]">{opt.label}</p>
                  <p className="text-xs text-[#4F5863]">{opt.description}</p>
                </div>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!preference.enabled}
                  onChange={() => toggleThreshold(opt.key)}
                  className="h-4 w-4 accent-[#26734D] cursor-pointer shrink-0"
                />
              </label>
            );
          })}
        </div>

        <div className="pt-3 border-t border-dashed border-[#CFC6B4] flex items-start gap-2 text-[11px] text-[#4F5863]">
          <ShieldCheck className="h-4 w-4 text-[#26734D] shrink-0 mt-0.5" />
          <p>
            Prepared for Firebase Cloud Messaging push delivery and Firestore notification preferences.
          </p>
        </div>
      </div>

      <div className="lg:col-span-5 bg-white border-2 border-[#BFB59E] rounded-[2px] p-5 flex flex-col">
        <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-[#17365D]">
          <div>
            <h3 className="font-display text-xl font-bold uppercase text-[#17365D]">
              Triggered Alert Log
            </h3>
            <p className="font-mono text-[11px] text-[#4F5863] tabular-nums">
              {alerts.length} logged for this booking
            </p>
          </div>
          {alerts.length > 0 && (
            <button
              type="button"
              onClick={onResetAlerts}
              className="font-mono text-[11px] font-bold uppercase text-[#17365D] underline cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>

        {alerts.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
            <Bell className="h-6 w-6 text-[#BFB59E] mb-2" />
            <p className="text-sm font-semibold text-[#252A30]">No alerts triggered yet</p>
            <p className="text-xs text-[#4F5863] mt-1 max-w-[230px]">
              Use the jump buttons on the live board to test 60m, 30m, 10m, and arrival notices.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-2.5 overflow-y-auto max-h-[290px] pr-1">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className={`rounded-[2px] border p-3 ${
                  alert.read
                    ? 'bg-[#F4F0E6] border-[#CFC6B4]'
                    : 'bg-[#FCF4D9] border-[#E5B52B]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-bold uppercase text-[#17365D]">{alert.title}</p>
                  <span className="font-mono text-[10px] text-[#4F5863] tabular-nums shrink-0">
                    {alert.triggeredAt}
                  </span>
                </div>
                <p className="text-xs text-[#252A30] mt-1 leading-relaxed">{alert.message}</p>
                {!alert.read && (
                  <button
                    type="button"
                    onClick={() => onMarkAlertRead(alert.id)}
                    className="mt-2 inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase text-[#26734D] cursor-pointer"
                  >
                    <Check className="h-3 w-3" />
                    <span>Mark acknowledged</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
