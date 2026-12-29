import { useEffect, useState } from 'react';
import { ArrowRight, Download, GitBranch, X } from 'lucide-react';
import { formatCurrency, formatDateDMY, formatDuration } from '../data/seedData';
import { downloadTicketPdf, generateTicketQrDataUrl } from '../services/ticketPdfService';
import { PassengerBooking, Station } from '../types/railway';
import { StatusLabel } from './ui/StatusLabel';

interface ETicketModalProps {
  booking: PassengerBooking;
  stations?: Station[];
  onClose: () => void;
  onCancelClick?: (booking: PassengerBooking) => void;
}

function stationDisplay(code: string, stations?: Station[]): string {
  const found = stations?.find((s) => s.code === code);
  return found ? `${found.name} (${found.code})` : code;
}

export function ETicketModal({
  booking,
  stations,
  onClose,
  onCancelClick,
}: ETicketModalProps) {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    void generateTicketQrDataUrl(booking).then((url) => {
      if (active) setQrUrl(url);
    });
    return () => {
      active = false;
    };
  }, [booking]);

  const handleDownloadPdf = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await downloadTicketPdf(booking, stations);
    } finally {
      setDownloading(false);
    }
  };

  const legs = booking.legs && booking.legs.length > 0 ? booking.legs : [];
  const isConnecting = legs.length > 1;
  const paxRows =
    booking.passengerDetails && booking.passengerDetails.length > 0
      ? booking.passengerDetails
      : Array.from({ length: Math.max(1, booking.passengers) }, (_, i) => ({
          name: i === 0 ? booking.passengerName : `Passenger ${i + 1}`,
          age: 0,
          gender: 'Other' as const,
        }));
  const seatTokens =
    legs.length <= 1 && booking.seats ? booking.seats.split(',').map((s) => s.trim()) : [];
  const fb = booking.fareBreakdown || {
    baseFare: booking.totalFare,
    reservationCharge: 0,
    tatkalCharge: 0,
    simulatedGst: 0,
    totalFare: booking.totalFare,
  };
  const canCancel =
    booking.status === 'Confirmed' ||
    booking.status === 'RAC' ||
    booking.status === 'Waitlisted';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#102642]/75 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Electronic ticket for PNR ${booking.pnr}`}
    >
      <div className="bg-white rounded-[2px] border-2 border-[#17365D] max-w-2xl w-full overflow-hidden my-auto max-h-[92dvh] flex flex-col">
        {/* Railway Document Header */}
        <div className="bg-[#17365D] border-b-[3px] border-[#E5B52B] px-5 py-4 flex items-start justify-between gap-4 text-white shrink-0">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-[#E5B52B]">
              SmartRail 2.0 · Electronic Reservation Slip (ERS)
            </p>
            <h2 className="font-board text-2xl sm:text-3xl font-bold uppercase tracking-[0.04em] mt-0.5 leading-none">
              PNR {booking.pnr}
            </h2>
            <p className="text-xs text-[#EAE4D6] mt-1">
              {booking.trainNumber} · {booking.trainName}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <StatusLabel status={booking.status} />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close ticket"
              className="p-1.5 rounded-[2px] text-[#EAE4D6] hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Ticket Body */}
        <div className="overflow-y-auto p-5 space-y-5 flex-1">
          {/* Mandatory Demo Notice */}
          <div className="bg-[#FCF4D9] border border-[#E5B52B] rounded-[2px] px-3.5 py-2 text-center text-[11px] font-bold text-[#252A30]">
            SmartRail Academic Demonstration Ticket – Not Valid for Official Railway Travel.
          </div>

          {/* Journey Strip + QR Code */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center bg-[#F9F7F2] border border-[#BFB59E] rounded-[2px] p-4">
            <div className="sm:col-span-8 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#4F5863]">Source</p>
                  <p className="font-board text-2xl font-bold text-[#17365D] leading-tight tabular-nums">
                    {booking.departureTime}
                  </p>
                  <span className="station-sign inline-block mt-1 px-2 py-0.5 text-[11px]">
                    {booking.originCode}
                  </span>
                </div>

                <div className="flex-1 flex flex-col items-center">
                  <span className="font-mono text-[10px] text-[#4F5863] uppercase">
                    {formatDateDMY(booking.journeyDate)}
                  </span>
                  <div className="w-full flex items-center gap-1 my-1">
                    <span className="h-[2px] flex-1 bg-[#17365D]" />
                    <ArrowRight className="h-4 w-4 text-[#17365D]" />
                  </div>
                  <span className="font-mono text-[10px] font-semibold text-[#17365D]">
                    {booking.classType} · {booking.quota} · {booking.platform}
                  </span>
                </div>

                <div className="text-right">
                  <p className="font-mono text-[10px] uppercase text-[#4F5863]">Destination</p>
                  <p className="font-board text-2xl font-bold text-[#17365D] leading-tight tabular-nums">
                    {booking.arrivalTime}
                  </p>
                  <span className="inline-block mt-1 px-2 py-0.5 bg-[#26734D] text-white font-board text-[11px] font-bold uppercase tracking-wider rounded-[2px]">
                    {booking.destinationCode}
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-dashed border-[#BFB59E] flex flex-wrap justify-between gap-2 text-xs text-[#252A30]">
                <span>
                  <strong>Boarding:</strong>{' '}
                  {stationDisplay(booking.boardingStationCode || booking.originCode, stations)}
                </span>
                <span>
                  <strong>Booked:</strong> {formatDateDMY(booking.bookedAt)}
                </span>
              </div>
            </div>

            <div className="sm:col-span-4 flex flex-col items-center justify-center sm:border-l sm:border-dashed sm:border-[#BFB59E] sm:pl-4">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt={`QR verification code for PNR ${booking.pnr}`}
                  className="h-28 w-28 border-2 border-[#17365D] bg-white p-1 rounded-[2px]"
                />
              ) : (
                <div className="h-28 w-28 border-2 border-[#BFB59E] bg-white flex items-center justify-center text-[10px] font-mono text-[#4F5863]">
                  Generating QR...
                </div>
              )}
              <span className="font-mono text-[9px] text-[#4F5863] mt-1.5 text-center break-all">
                Scan Reference
              </span>
            </div>
          </div>

          {/* Connecting Journey Legs */}
          {isConnecting && (
            <section className="space-y-2">
              <h3 className="font-board text-base font-bold uppercase tracking-[0.04em] text-[#17365D] inline-flex items-center gap-1.5">
                <GitBranch className="h-4 w-4 text-[#26734D]" />
                <span>Connecting Journey Legs ({legs.length} Trains)</span>
              </h3>

              <div className="border border-[#17365D] rounded-[2px] divide-y divide-[#CFC6B4] overflow-hidden">
                {legs.map((leg, idx) => {
                  const ic = booking.interchanges?.[idx];
                  return (
                    <div key={`${leg.trainNumber}-${idx}`}>
                      <div className="p-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div>
                          <p className="font-board text-sm font-bold text-[#17365D] uppercase">
                            Leg {idx + 1}: {leg.trainNumber} · {leg.trainName}
                          </p>
                          <p className="font-mono text-[#252A30] tabular-nums mt-0.5">
                            {leg.originCode} {leg.departureTime} → {leg.destinationCode}{' '}
                            {leg.arrivalTime} IST · {formatDuration(leg.durationMinutes)} ·{' '}
                            {leg.platform}
                          </p>
                        </div>
                        <div className="sm:text-right font-mono tabular-nums">
                          <p className="font-bold text-[#17365D]">
                            {leg.classType} · Coach {leg.coach}
                          </p>
                          <p className="text-[#4F5863]">
                            {leg.seats} · {formatCurrency(leg.subtotalFare)}
                          </p>
                        </div>
                      </div>

                      {ic && (
                        <div className="bg-[#FCF4D9] border-t border-[#E5B52B] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#252A30]">
                          <span className="station-sign px-2 py-0.5 text-[10px]">
                            Interchange at {ic.stationCode}
                          </span>
                          <span className="font-mono text-[#8C6300] tabular-nums">
                            Wait {formatDuration(ic.waitMinutes)} ({ic.arrivalTime} → {ic.departureTime} IST)
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Passenger Table */}
          <section className="space-y-2">
            <h3 className="font-board text-base font-bold uppercase tracking-[0.04em] text-[#17365D]">
              Passenger Details &amp; Allocation
            </h3>
            <div className="border border-[#BFB59E] rounded-[2px] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#252A30] text-[#E5B52B] font-mono text-[10px] uppercase">
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">Name</th>
                    <th className="py-2 px-3">Age / Gender</th>
                    <th className="py-2 px-3">Coach / Berth</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE4D6]">
                  {paxRows.map((pax, idx) => (
                    <tr key={`${pax.name}-${idx}`}>
                      <td className="py-2 px-3 font-mono text-[#4F5863]">{idx + 1}</td>
                      <td className="py-2 px-3 font-semibold text-[#17365D]">{pax.name}</td>
                      <td className="py-2 px-3 text-[#252A30]">
                        {pax.age > 0 ? `${pax.age} yrs` : '--'} · {pax.gender}
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold text-[#17365D]">
                        {isConnecting
                          ? `See legs (${booking.coach})`
                          : `${booking.coach} · ${seatTokens[idx] || booking.seats}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Fare Breakdown */}
          <section className="bg-[#F9F7F2] border border-[#BFB59E] rounded-[2px] p-4 space-y-1.5 text-xs">
            <h3 className="font-board text-sm font-bold uppercase tracking-[0.04em] text-[#17365D] mb-2">
              Fare Breakdown (Demo INR)
            </h3>
            <div className="flex justify-between text-[#252A30]">
              <span>Base Ticket Fare</span>
              <span className="font-mono tabular-nums">{formatCurrency(fb.baseFare)}</span>
            </div>
            <div className="flex justify-between text-[#252A30]">
              <span>Reservation Charge</span>
              <span className="font-mono tabular-nums">{formatCurrency(fb.reservationCharge)}</span>
            </div>
            {fb.tatkalCharge > 0 && (
              <div className="flex justify-between text-[#252A30]">
                <span>Tatkal (TQ) Surcharge</span>
                <span className="font-mono tabular-nums">{formatCurrency(fb.tatkalCharge)}</span>
              </div>
            )}
            {fb.simulatedGst > 0 && (
              <div className="flex justify-between text-[#252A30]">
                <span>GST (Simulated)</span>
                <span className="font-mono tabular-nums">{formatCurrency(fb.simulatedGst)}</span>
              </div>
            )}
            <div className="pt-2 mt-2 ticket-seam flex justify-between items-center text-sm font-bold text-[#17365D]">
              <span>Total Fare</span>
              <span className="font-board text-2xl tabular-nums">
                {formatCurrency(fb.totalFare)}
              </span>
            </div>
          </section>

          {/* Cancellation Record (if cancelled) */}
          {booking.cancellation && (
            <section className="bg-[#FBEAEA] border-2 border-[#9B2C2C] rounded-[2px] p-4 space-y-1.5 text-xs">
              <p className="font-board text-sm font-bold uppercase tracking-[0.04em] text-[#9B2C2C]">
                Cancellation &amp; Simulated Refund Record
              </p>
              <p className="text-[#252A30]">
                <strong>Cancelled On:</strong>{' '}
                {new Date(booking.cancellation.cancelledAt).toLocaleString('en-IN')} ·{' '}
                <strong>Reason:</strong> {booking.cancellation.reason}
              </p>
              <p className="text-[#4F5863]">{booking.cancellation.refundRuleApplied}</p>
              <div className="flex flex-wrap gap-4 pt-1 font-mono font-bold text-[#9B2C2C]">
                <span>Charge: {formatCurrency(booking.cancellation.cancellationCharge)}</span>
                <span>
                  Estimated Simulated Refund:{' '}
                  {formatCurrency(booking.cancellation.estimatedRefund)}
                </span>
              </div>
              <p className="text-[11px] font-medium text-[#252A30]">
                Status: {booking.cancellation.refundStatus} — No actual bank refund has been processed.
              </p>
            </section>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <div className="px-5 py-3.5 bg-[#EAE4D6] border-t-2 border-[#17365D] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div>
            {canCancel && onCancelClick && (
              <button
                type="button"
                onClick={() => onCancelClick(booking)}
                className="px-3.5 py-2 rounded-[2px] border border-[#9B2C2C] bg-white hover:bg-[#FBEAEA] text-xs font-bold text-[#9B2C2C] cursor-pointer"
              >
                Cancel Booking
              </button>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-[2px] border border-[#BFB59E] bg-white hover:bg-[#F9F7F2] text-xs font-semibold text-[#252A30] cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadPdf()}
              className="px-5 py-2 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] disabled:opacity-60 text-white font-board text-sm font-bold uppercase tracking-[0.06em] inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>{downloading ? 'Preparing PDF...' : 'Download PDF Ticket'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
