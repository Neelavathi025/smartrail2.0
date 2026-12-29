import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { formatDateDMY, formatDuration } from '../data/seedData';
import { PassengerBooking, Station } from '../types/railway';

const DEMO_LABEL =
  'SmartRail Academic Demonstration Ticket – Not Valid for Official Railway Travel.';

// Palette aligned with SmartRail 2.0 Indian Railway identity
const RAIL_BLUE: [number, number, number] = [23, 54, 93]; // #17365D
const RAIL_YELLOW: [number, number, number] = [229, 181, 43]; // #E5B52B
const RAIL_GREEN: [number, number, number] = [38, 115, 77]; // #26734D
const RAIL_RED: [number, number, number] = [155, 44, 44]; // #9B2C2C
const RAIL_AMBER: [number, number, number] = [140, 99, 0]; // #8C6300
const IVORY: [number, number, number] = [244, 240, 230]; // #F4F0E6
const LIGHT_PAPER: [number, number, number] = [249, 247, 242]; // #F9F7F2
const BORDER: [number, number, number] = [191, 181, 158]; // #BFB59E
const CHARCOAL: [number, number, number] = [37, 42, 48]; // #252A30
const MUTED: [number, number, number] = [79, 88, 99]; // #4F5863
const SOFT_YELLOW: [number, number, number] = [252, 244, 217]; // #FCF4D9

function pdfCurrency(amount: number): string {
  // jsPDF standard Helvetica font does not embed the ₹ glyph reliably across PDF viewers
  return `INR ${amount.toLocaleString('en-IN')}`;
}

function resolveStationText(code: string, stations?: Station[]): string {
  if (!stations || stations.length === 0) return code;
  const found = stations.find((s) => s.code === code);
  return found ? `${found.name} (${found.code})` : code;
}

export async function generateTicketQrDataUrl(booking: PassengerBooking): Promise<string> {
  const reference =
    booking.qrReference ||
    `SMARTRAIL2|PNR:${booking.pnr}|DATE:${booking.journeyDate}|DEMO`;
  return QRCode.toDataURL(reference, {
    width: 240,
    margin: 1,
    color: {
      dark: '#17365D',
      light: '#FFFFFF',
    },
  });
}

function statusRgb(status: PassengerBooking['status']): [number, number, number] {
  if (status === 'Confirmed' || status === 'Completed') return RAIL_GREEN;
  if (status === 'Cancelled') return RAIL_RED;
  return RAIL_AMBER;
}

export async function buildTicketPdf(
  booking: PassengerBooking,
  stations?: Station[]
): Promise<jsPDF> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  const qrDataUrl = await generateTicketQrDataUrl(booking);

  const drawFooter = () => {
    doc.setFillColor(...SOFT_YELLOW);
    doc.setDrawColor(...RAIL_YELLOW);
    doc.setLineWidth(0.5);
    doc.rect(margin, pageHeight - 19, contentWidth, 11, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...CHARCOAL);
    doc.text(DEMO_LABEL, pageWidth / 2, pageHeight - 12.3, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...MUTED);
    doc.text(
      `Generated from SmartRail 2.0 saved reservation database | Ref: ${booking.qrReference || booking.pnr}`,
      pageWidth / 2,
      pageHeight - 5.2,
      { align: 'center' }
    );
  };

  let y = 0;

  // --- Header Band ---
  doc.setFillColor(...RAIL_BLUE);
  doc.rect(0, 0, pageWidth, 27, 'F');
  doc.setFillColor(...RAIL_YELLOW);
  doc.rect(0, 27, pageWidth, 2.2, 'F');

  // Brand box
  doc.setFillColor(...RAIL_YELLOW);
  doc.rect(margin, 7, 11, 11, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...RAIL_BLUE);
  doc.text('SR', margin + 5.5, 14.3, { align: 'center' });

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('SMARTRAIL 2.0', margin + 14.5, 12.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...RAIL_YELLOW);
  doc.text('ELECTRONIC RESERVATION SLIP (ERS) · DIGITAL RAILWAY TICKET', margin + 14.5, 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text(`BOOKED: ${formatDateDMY(booking.bookedAt)}`, pageWidth - margin, 12.5, {
    align: 'right',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(230, 235, 241);
  doc.text(
    booking.journeyType === 'connecting' ? 'CONNECTING MULTI-LEG TICKET' : 'DIRECT JOURNEY TICKET',
    pageWidth - margin,
    18,
    { align: 'right' }
  );

  y = 35;

  // --- PNR Banner + QR Box ---
  const qrSize = 31;
  const pnrBoxWidth = contentWidth - qrSize - 4;

  doc.setFillColor(...LIGHT_PAPER);
  doc.setDrawColor(...RAIL_BLUE);
  doc.setLineWidth(0.6);
  doc.rect(margin, y, pnrBoxWidth, qrSize, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text('10-DIGIT PNR NUMBER', margin + 5, y + 6.5);

  doc.setFont('courier', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...RAIL_BLUE);
  doc.text(booking.pnr, margin + 5, y + 15.5);

  // Status badge
  const badgeColor = statusRgb(booking.status);
  doc.setFillColor(...badgeColor);
  doc.rect(margin + pnrBoxWidth - 36, y + 4.5, 31, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(booking.status.toUpperCase(), margin + pnrBoxWidth - 20.5, y + 9.2, {
    align: 'center',
  });

  doc.setDrawColor(...BORDER);
  doc.setLineDashPattern([1.5, 1.5], 0);
  doc.line(margin + 5, y + 19, margin + pnrBoxWidth - 5, y + 19);
  doc.setLineDashPattern([], 0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...CHARCOAL);
  doc.text(
    `Class: ${booking.classType}   |   Quota: ${booking.quota}   |   Passengers: ${booking.passengers}   |   Date: ${formatDateDMY(booking.journeyDate)}`,
    margin + 5,
    y + 25.5
  );

  // QR Container
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...RAIL_BLUE);
  doc.setLineWidth(0.6);
  doc.rect(margin + pnrBoxWidth + 4, y, qrSize, qrSize, 'FD');
  doc.addImage(qrDataUrl, 'PNG', margin + pnrBoxWidth + 5.5, y + 1.5, qrSize - 3, qrSize - 3);

  y += qrSize + 5;

  // --- Journey Overview Block ---
  doc.setFillColor(...IVORY);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.4);
  doc.rect(margin, y, contentWidth, 26, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...RAIL_BLUE);
  doc.text(`${booking.trainNumber} — ${booking.trainName}`, margin + 4, y + 6.5);

  const boarding = booking.boardingStationCode || booking.originCode;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...MUTED);
  doc.text('FROM / SOURCE', margin + 4, y + 12.5);
  doc.text('BOARDING STATION', margin + 62, y + 12.5);
  doc.text('TO / DESTINATION', margin + 120, y + 12.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...CHARCOAL);
  doc.text(resolveStationText(booking.originCode, stations), margin + 4, y + 17.5, {
    maxWidth: 55,
  });
  doc.text(resolveStationText(boarding, stations), margin + 62, y + 17.5, {
    maxWidth: 55,
  });
  doc.text(resolveStationText(booking.destinationCode, stations), margin + 120, y + 17.5, {
    maxWidth: 58,
  });

  doc.setFont('courier', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...RAIL_BLUE);
  doc.text(`DEP: ${booking.departureTime} IST`, margin + 4, y + 23);
  doc.text(`PF: ${booking.platform}`, margin + 62, y + 23);
  doc.text(`ARR: ${booking.arrivalTime} IST`, margin + 120, y + 23);

  y += 31;

  // --- Connecting Journey Legs & Interchanges (or Direct Leg Summary) ---
  const legs = booking.legs && booking.legs.length > 0 ? booking.legs : [];
  if (legs.length > 1) {
    doc.setFillColor(...RAIL_BLUE);
    doc.rect(margin, y, contentWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text(
      `CONNECTING JOURNEY ITINERARY (${legs.length} TRAIN LEGS · ${booking.interchanges?.length || legs.length - 1} INTERCHANGE${legs.length > 2 ? 'S' : ''})`,
      margin + 3.5,
      y + 4.5
    );
    y += 7.5;

    legs.forEach((leg, idx) => {
      if (y > pageHeight - 52) {
        drawFooter();
        doc.addPage();
        y = 16;
      }

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...RAIL_BLUE);
      doc.setLineWidth(0.35);
      doc.rect(margin, y, contentWidth, 16, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.6);
      doc.setTextColor(...RAIL_BLUE);
      doc.text(`LEG ${idx + 1}: ${leg.trainNumber} · ${leg.trainName}`, margin + 3.5, y + 5.2);

      doc.setFont('courier', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...CHARCOAL);
      doc.text(
        `${leg.originCode} (${leg.departureTime} IST) -> ${leg.destinationCode} (${leg.arrivalTime} IST)  |  ${formatDuration(leg.durationMinutes)}  |  ${leg.distanceKm} km`,
        margin + 3.5,
        y + 10
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(...MUTED);
      doc.text(
        `Class: ${leg.classType}  |  Coach: ${leg.coach}  |  Berth/Seat: ${leg.seats}  |  ${leg.platform}  |  Subtotal: ${pdfCurrency(leg.subtotalFare)}`,
        margin + 3.5,
        y + 14.2
      );
      y += 17.5;

      const ic = booking.interchanges?.[idx];
      if (ic) {
        doc.setFillColor(...SOFT_YELLOW);
        doc.setDrawColor(...RAIL_YELLOW);
        doc.setLineWidth(0.45);
        doc.rect(margin + 4, y, contentWidth - 8, 7.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        doc.setTextColor(...CHARCOAL);
        doc.text(
          `CHANGE TRAIN AT ${resolveStationText(ic.stationCode, stations)}  |  ARR ${ic.arrivalTime} IST -> DEP ${ic.departureTime} IST  |  WAIT: ${formatDuration(ic.waitMinutes)}`,
          margin + 7,
          y + 5
        );
        y += 9;
      }
    });

    y += 2;
  }

  // --- Passenger Details Table ---
  if (y > pageHeight - 62) {
    drawFooter();
    doc.addPage();
    y = 16;
  }

  doc.setFillColor(...RAIL_BLUE);
  doc.rect(margin, y, contentWidth, 6.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text('PASSENGER DETAILS & SEAT ALLOCATION', margin + 3.5, y + 4.5);
  y += 6.5;

  // Table header
  doc.setFillColor(...IVORY);
  doc.setDrawColor(...BORDER);
  doc.rect(margin, y, contentWidth, 6.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...RAIL_BLUE);
  doc.text('#', margin + 3, y + 4.5);
  doc.text('PASSENGER NAME', margin + 12, y + 4.5);
  doc.text('AGE', margin + 68, y + 4.5);
  doc.text('GENDER', margin + 82, y + 4.5);
  doc.text('COACH / SEAT', margin + 104, y + 4.5);
  doc.text('STATUS', pageWidth - margin - 4, y + 4.5, { align: 'right' });
  y += 6.5;

  const paxRows =
    booking.passengerDetails && booking.passengerDetails.length > 0
      ? booking.passengerDetails
      : Array.from({ length: Math.max(1, booking.passengers) }, (_, i) => ({
          name: i === 0 ? booking.passengerName : `Passenger ${i + 1}`,
          age: 0,
          gender: 'Other' as const,
        }));

  const seatTokens =
    legs.length === 1 && booking.seats ? booking.seats.split(',').map((s) => s.trim()) : [];

  paxRows.forEach((pax, idx) => {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER);
    doc.rect(margin, y, contentWidth, 7, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...CHARCOAL);
    doc.text(String(idx + 1), margin + 3, y + 4.8);
    doc.setFont('helvetica', 'bold');
    doc.text(pax.name.slice(0, 32), margin + 12, y + 4.8);
    doc.setFont('helvetica', 'normal');
    doc.text(pax.age > 0 ? String(pax.age) : '--', margin + 68, y + 4.8);
    doc.text(pax.gender, margin + 82, y + 4.8);
    const seatDisplay =
      legs.length > 1
        ? `See legs (${booking.coach})`
        : `${booking.coach} / ${seatTokens[idx] || booking.seats || 'TBC'}`;
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.4);
    doc.text(seatDisplay.slice(0, 28), margin + 104, y + 4.8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...badgeColor);
    doc.text(booking.status.toUpperCase(), pageWidth - margin - 4, y + 4.8, { align: 'right' });
    y += 7;
  });

  y += 5;

  // --- Fare Breakdown ---
  if (y > pageHeight - 54) {
    drawFooter();
    doc.addPage();
    y = 16;
  }

  const fb = booking.fareBreakdown || {
    baseFare: booking.totalFare,
    reservationCharge: 0,
    tatkalCharge: 0,
    simulatedGst: 0,
    totalFare: booking.totalFare,
  };

  doc.setFillColor(...RAIL_BLUE);
  doc.rect(margin, y, contentWidth, 6.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text('FARE BREAKDOWN (DEMONSTRATION INR)', margin + 3.5, y + 4.5);
  y += 6.5;

  const fareLines: [string, string][] = [
    ['Base Ticket Fare', pdfCurrency(fb.baseFare)],
    ['Reservation Charge (Demo)', pdfCurrency(fb.reservationCharge)],
  ];
  if (fb.tatkalCharge > 0) {
    fareLines.push(['Tatkal (TQ) Surcharge (Demo)', pdfCurrency(fb.tatkalCharge)]);
  }
  if (fb.simulatedGst > 0) {
    fareLines.push(['GST (Simulated AC Rail 5%)', pdfCurrency(fb.simulatedGst)]);
  }

  fareLines.forEach(([label, val]) => {
    doc.setFillColor(...LIGHT_PAPER);
    doc.setDrawColor(...BORDER);
    doc.rect(margin, y, contentWidth, 6.2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...CHARCOAL);
    doc.text(label, margin + 4, y + 4.3);
    doc.setFont('courier', 'normal');
    doc.text(val, pageWidth - margin - 4, y + 4.3, { align: 'right' });
    y += 6.2;
  });

  doc.setFillColor(...IVORY);
  doc.setDrawColor(...RAIL_BLUE);
  doc.setLineWidth(0.5);
  doc.rect(margin, y, contentWidth, 8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...RAIL_BLUE);
  doc.text('TOTAL FARE PAID (DEMO)', margin + 4, y + 5.4);
  doc.setFont('courier', 'bold');
  doc.setFontSize(10.5);
  doc.text(pdfCurrency(fb.totalFare), pageWidth - margin - 4, y + 5.4, { align: 'right' });
  y += 12;

  // --- Cancellation & Refund Record (if cancelled) ---
  if (booking.cancellation) {
    const c = booking.cancellation;
    if (y > pageHeight - 46) {
      drawFooter();
      doc.addPage();
      y = 16;
    }

    doc.setFillColor(...RAIL_RED);
    doc.rect(margin, y, contentWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text('CANCELLATION & SIMULATED REFUND RECORD', margin + 3.5, y + 4.5);
    y += 6.5;

    doc.setFillColor(251, 234, 234);
    doc.setDrawColor(...RAIL_RED);
    doc.setLineWidth(0.4);
    doc.rect(margin, y, contentWidth, 21, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...CHARCOAL);
    doc.text(`Cancelled At: ${new Date(c.cancelledAt).toLocaleString('en-IN')}`, margin + 4, y + 5);
    doc.text(`Reason: ${c.reason}`, margin + 4, y + 9.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.text(`Rule: ${c.refundRuleApplied}`, margin + 4, y + 14);
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...RAIL_RED);
    doc.text(
      `Simulated Charge: ${pdfCurrency(c.cancellationCharge)}   |   Estimated Simulated Refund: ${pdfCurrency(c.estimatedRefund)} (${c.refundStatus})`,
      margin + 4,
      y + 18.6
    );
  }

  drawFooter();
  return doc;
}

export async function downloadTicketPdf(
  booking: PassengerBooking,
  stations?: Station[]
): Promise<void> {
  const doc = await buildTicketPdf(booking, stations);
  doc.save(`SmartRail-PNR-${booking.pnr}.pdf`);
}
