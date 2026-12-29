import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { formatCurrency, formatDateDMY } from '../data/seedData';
import { bookingApiService } from '../services/bookingApiService';
import { CancellationEstimate, PassengerBooking, UserProfile } from '../types/railway';

interface CancelBookingModalProps {
  booking: PassengerBooking;
  user: UserProfile;
  onClose: () => void;
  onCancelled: (updated: PassengerBooking) => void;
}

const CANCELLATION_REASONS = [
  'Change of travel plan',
  'Booked another train',
  'Personal / schedule conflict',
  'Incorrect date or station entered',
  'Other',
];

export function CancelBookingModal({
  booking,
  user,
  onClose,
  onCancelled,
}: CancelBookingModalProps) {
  const [estimate, setEstimate] = useState<CancellationEstimate | null>(null);
  const [loadingEstimate, setLoadingEstimate] = useState(true);
  const [reason, setReason] = useState(CANCELLATION_REASONS[0]);
  const [acknowledged, setAcknowledged] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    setLoadingEstimate(true);
    setErrorMsg('');
    void bookingApiService.fetchCancellationPreview(booking.id, user).then((res) => {
      if (!active) return;
      if (res.ok && res.estimate) {
        setEstimate(res.estimate);
      } else {
        setErrorMsg(res.error || 'Could not calculate simulated cancellation charge.');
      }
      setLoadingEstimate(false);
    });
    return () => {
      active = false;
    };
  }, [booking.id, user]);

  const handleConfirmCancel = async () => {
    if (submitting || !acknowledged || !estimate?.eligible) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await bookingApiService.cancelBooking(booking.id, reason, user);
      if (!res.ok || !res.booking) {
        setErrorMsg(res.error || 'Cancellation failed. Please try again.');
        return;
      }
      onCancelled(res.booking);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#102642]/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Cancel booking PNR ${booking.pnr}`}
    >
      <div className="bg-white rounded-[2px] border-2 border-[#17365D] max-w-md w-full overflow-hidden">
        <div className="bg-[#9B2C2C] border-b-[3px] border-[#E5B52B] text-white px-5 py-3.5 flex items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-[#FCF4D9]">
              Confirm Cancellation Request
            </p>
            <h2 className="font-board text-xl font-bold uppercase tracking-[0.04em]">
              PNR {booking.pnr}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cancellation dialog"
            className="p-1 text-white/80 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="bg-[#F9F7F2] border border-[#CFC6B4] rounded-[2px] p-3 text-xs space-y-1">
            <p className="font-bold text-[#17365D]">
              {booking.trainNumber} · {booking.trainName}
            </p>
            <p className="font-mono text-[#252A30]">
              {booking.originCode} → {booking.destinationCode} · {formatDateDMY(booking.journeyDate)} ·{' '}
              {booking.classType} ({booking.passengers} Pax)
            </p>
          </div>

          {loadingEstimate ? (
            <div className="p-4 text-center text-xs font-mono text-[#4F5863] border border-[#CFC6B4] rounded-[2px]">
              Calculating simulated cancellation charges...
            </div>
          ) : estimate ? (
            <div className="space-y-3">
              {!estimate.eligible ? (
                <div className="bg-[#FBEAEA] border border-[#9B2C2C] rounded-[2px] p-3 text-xs font-medium text-[#9B2C2C]">
                  {estimate.reasonIfIneligible || 'This booking is not eligible for cancellation.'}
                </div>
              ) : (
                <>
                  <div className="border-2 border-[#17365D] rounded-[2px] overflow-hidden text-xs">
                    <div className="flex justify-between px-3.5 py-2 bg-white border-b border-[#EAE4D6]">
                      <span className="text-[#4F5863]">Original Fare Paid (Demo)</span>
                      <span className="font-mono font-bold text-[#17365D]">
                        {formatCurrency(estimate.totalFare)}
                      </span>
                    </div>
                    <div className="flex justify-between px-3.5 py-2 bg-white border-b border-[#EAE4D6]">
                      <span className="text-[#4F5863]">Simulated Cancellation Charge</span>
                      <span className="font-mono font-bold text-[#9B2C2C]">
                        − {formatCurrency(estimate.cancellationCharge)}
                      </span>
                    </div>
                    <div className="flex justify-between px-3.5 py-2.5 bg-[#E6F2EB] font-bold">
                      <span className="text-[#1C573A]">Estimated Simulated Refund</span>
                      <span className="font-board text-xl text-[#26734D] leading-none tabular-nums">
                        {formatCurrency(estimate.estimatedRefund)}
                      </span>
                    </div>
                  </div>

                  <p className="text-[11px] text-[#4F5863] leading-snug">
                    <strong>Rule applied:</strong> {estimate.refundRuleApplied}
                  </p>

                  <div>
                    <label
                      htmlFor="cancel-reason"
                      className="block font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] mb-1"
                    >
                      Cancellation Reason
                    </label>
                    <select
                      id="cancel-reason"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-xs font-medium text-[#252A30]"
                    >
                      {CANCELLATION_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="flex items-start gap-2.5 bg-[#FCF4D9] border border-[#E5B52B] rounded-[2px] p-2.5 text-[11px] text-[#252A30] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={acknowledged}
                      onChange={(e) => setAcknowledged(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#9B2C2C] cursor-pointer"
                    />
                    <span>
                      I confirm cancelling PNR <strong>{booking.pnr}</strong>. I understand this is a
                      simulated refund estimate and <strong>no actual bank refund is processed</strong>.
                    </span>
                  </label>
                </>
              )}
            </div>
          ) : null}

          {errorMsg && (
            <div className="flex items-start gap-2 bg-[#FBEAEA] border border-[#9B2C2C] rounded-[2px] p-2.5 text-xs text-[#9B2C2C]">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2 border-t border-[#EAE4D6]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-xs font-semibold text-[#252A30] hover:bg-[#EAE4D6] cursor-pointer"
            >
              Keep Booking
            </button>
            <button
              type="button"
              disabled={!estimate?.eligible || !acknowledged || submitting}
              onClick={() => void handleConfirmCancel()}
              className="px-4 py-2 rounded-[2px] bg-[#9B2C2C] hover:bg-[#7B2222] disabled:opacity-45 text-white font-board text-sm font-bold uppercase tracking-[0.05em] cursor-pointer"
            >
              {submitting ? 'Cancelling...' : 'Confirm Cancellation'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
