import { CheckCircle2, Clock, AlertTriangle, XCircle, Wrench } from 'lucide-react';
import { BookingStatus, TrainStatus } from '../../types/railway';

type StatusValue = BookingStatus | TrainStatus | 'Operational' | 'Upgrading';

interface StatusLabelProps {
  status: StatusValue;
}

const STATUS_MAP: Record<
  StatusValue,
  { text: string; bg: string; icon: typeof CheckCircle2 }
> = {
  Confirmed: { text: 'text-[#26734D]', bg: 'bg-[#E6F2EB] border-[#B7D9C6]', icon: CheckCircle2 },
  'On Schedule': { text: 'text-[#26734D]', bg: 'bg-[#E6F2EB] border-[#B7D9C6]', icon: CheckCircle2 },
  Operational: { text: 'text-[#26734D]', bg: 'bg-[#E6F2EB] border-[#B7D9C6]', icon: CheckCircle2 },
  RAC: { text: 'text-[#8C6300]', bg: 'bg-[#FCF4D9] border-[#E5CE85]', icon: Clock },
  Waitlisted: { text: 'text-[#8C6300]', bg: 'bg-[#FCF4D9] border-[#E5CE85]', icon: Clock },
  Delayed: { text: 'text-[#8C6300]', bg: 'bg-[#FCF4D9] border-[#E5CE85]', icon: AlertTriangle },
  Upgrading: { text: 'text-[#8C6300]', bg: 'bg-[#FCF4D9] border-[#E5CE85]', icon: Wrench },
  Completed: { text: 'text-[#4F5863]', bg: 'bg-[#EAE4D6] border-[#CFC6B4]', icon: CheckCircle2 },
  Maintenance: { text: 'text-[#4F5863]', bg: 'bg-[#EAE4D6] border-[#CFC6B4]', icon: Wrench },
  Cancelled: { text: 'text-[#9B2C2C]', bg: 'bg-[#FBEAEA] border-[#E5B8B8]', icon: XCircle },
};

export function StatusLabel({ status }: StatusLabelProps) {
  const cfg = STATUS_MAP[status];
  const Icon = cfg.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] border text-[11px] font-bold uppercase tracking-wide whitespace-nowrap ${cfg.text} ${cfg.bg}`}
    >
      <Icon className="h-3 w-3 shrink-0" strokeWidth={2.2} />
      <span>{status}</span>
    </span>
  );
}
