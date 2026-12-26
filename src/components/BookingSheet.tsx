import React, { useEffect, useMemo, useState } from 'react';
import { VILLAS, VILLA_MAP } from '../data/resortData';
import { VillaId } from '../types';

interface BookingSheetProps {
  open: boolean;
  selectedVillaId: VillaId;
  onSelectVilla: (id: VillaId) => void;
  onClose: () => void;
}

/** How many months ahead can be booked */
const MONTHS_AHEAD = 12;

/** Calendar days as whole numbers, so month ends and clock changes cannot skew the nights */
const dayNumber = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m, d) / 86400000);
const formatDay = (day: number) =>
  new Date(day * 86400000).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

const revealOnMount = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

export const BookingSheet: React.FC<BookingSheetProps> = ({
  open,
  selectedVillaId,
  onSelectVilla,
  onClose,
}) => {
  const [now] = useState(() => new Date());
  const today = dayNumber(now.getFullYear(), now.getMonth(), now.getDate());
  const [monthIdx, setMonthIdx] = useState(0);
  const [startDay, setStartDay] = useState(today + 1);
  const [endDay, setEndDay] = useState<number | null>(today + 5);
  const [wantedGuests, setGuests] = useState<number>(2);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const villa = VILLA_MAP[selectedVillaId];
  const guests = Math.min(wantedGuests, villa.maxGuests);
  const first = new Date(Date.UTC(now.getFullYear(), now.getMonth() + monthIdx, 1));
  const year = first.getUTCFullYear();
  const month = first.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const monthLabel = first.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  // The villa can also change outside this sheet
  useEffect(() => {
    setSubmitted(false);
  }, [villa]);

  useEffect(() => {
    if (!open) return;
    setSubmitted(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleSelectVilla = (id: VillaId) => {
    onSelectVilla(id);
  };

  const handleDayClick = (day: number) => {
    setSubmitted(false);
    if (endDay === null && day > startDay) {
      setEndDay(day);
    } else {
      setStartDay(day);
      setEndDay(null);
    }
  };

  const nights = useMemo(() => (endDay === null ? 0 : endDay - startDay), [startDay, endDay]);
  const total = nights * villa.pricePerNight;

  if (!open) return null;

  const cells: Array<number | null> = [];
  for (let i = 0; i < (first.getUTCDay() + 6) % 7; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div className="booking-backdrop" onClick={onClose}>
      <aside
        className="booking-sheet"
        onClick={(e) => e.stopPropagation()}
        aria-label="Book a stay"
      >
        <div className="booking-sheet__header">
          <h2 className="booking-sheet__title">Book a stay</h2>
          <button className="booking-sheet__close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        {/* Villa list */}
        <div className="booking-villas">
          {VILLAS.map((v) => {
            const active = v.id === selectedVillaId;
            return (
              <button
                key={v.id}
                className={`booking-villa-row ${active ? 'is-active' : ''}`}
                onClick={() => handleSelectVilla(v.id)}
              >
                <span>{v.name}</span>
                <span>${v.pricePerNight.toLocaleString()}</span>
              </button>
            );
          })}
        </div>

        {/* Calendar */}
        <div className="booking-cal">
          <div className="booking-cal__nav">
            <button
              onClick={() => setMonthIdx((m) => Math.max(0, m - 1))}
              disabled={monthIdx === 0}
              aria-label="Previous month"
            >
              ←
            </button>
            <span className="booking-cal__month">{monthLabel}</span>
            <button
              onClick={() => setMonthIdx((m) => Math.min(MONTHS_AHEAD - 1, m + 1))}
              disabled={monthIdx === MONTHS_AHEAD - 1}
              aria-label="Next month"
            >
              →
            </button>
          </div>

          <div className="booking-cal__grid">
            {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
              <span key={d} className="booking-cal__dow">
                {d}
              </span>
            ))}
            {cells.map((date, i) => {
              if (!date) return <span key={`empty-${i}`} />;
              const day = dayNumber(year, month, date);
              const isStart = day === startDay;
              const isEnd = day === endDay;
              const inRange = endDay !== null && day > startDay && day < endDay;
              const isPast = day < today;
              return (
                <button
                  key={day}
                  disabled={isPast}
                  onClick={() => handleDayClick(day)}
                  className={`booking-cal__day ${isStart || isEnd ? 'is-endpoint' : ''} ${
                    inRange ? 'is-in-range' : ''
                  }`}
                >
                  {date}
                </button>
              );
            })}
          </div>
        </div>

        {/* Guests */}
        <div className="booking-guests">
          <span className="booking-guests__label">Guests</span>
          <div className="booking-guests__ctrl">
            <button
              onClick={() => setGuests(Math.max(1, guests - 1))}
              disabled={guests <= 1}
              aria-label="Decrease guests"
            >
              −
            </button>
            <span className="booking-guests__val">{guests}</span>
            <button
              onClick={() => setGuests(Math.min(villa.maxGuests, guests + 1))}
              disabled={guests >= villa.maxGuests}
              aria-label="Increase guests"
            >
              +
            </button>
            <span className="booking-guests__max">up to {villa.maxGuests}</span>
          </div>
        </div>

        {/* Name & Email */}
        <div className="booking-inputs">
          <label htmlFor="booking-name">
            <span>Name</span>
            <input
              id="booking-name"
              name="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
            />
          </label>
          <label htmlFor="booking-email">
            <span>Email</span>
            <input
              id="booking-email"
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>
        </div>

        {/* Total price */}
        <div className="booking-total">
          {nights > 0 && (
            <span className="booking-total__amount">${total.toLocaleString()}</span>
          )}
          <span className="booking-total__detail">
            {endDay === null
              ? `From ${formatDay(startDay)}. Now pick the day you leave.`
              : `${nights} ${nights === 1 ? 'night' : 'nights'}, ${formatDay(startDay)} to ${formatDay(endDay)}`}
          </span>
        </div>

        <button
          className="btn-pink booking-submit"
          onClick={() => setSubmitted(true)}
          disabled={endDay === null}
        >
          Request these dates
        </button>

        {submitted && endDay !== null && (
          <div ref={revealOnMount} className="booking-preview" role="status">
            <strong>Your request would look like this</strong>
            <span>
              {villa.name}, {formatDay(startDay)} to {formatDay(endDay)}, {guests}{' '}
              {guests === 1 ? 'guest' : 'guests'}, ${total.toLocaleString()}
            </span>
            {(name.trim() || email.trim()) && (
              <span>{[name.trim(), email.trim()].filter(Boolean).join(', ')}</span>
            )}
            <span>This is a concept, so nothing was sent.</span>
          </div>
        )}

        <p className="booking-note">
          Miravane is a 3D concept. No booking request or personal data is sent anywhere.
        </p>
      </aside>
    </div>
  );
};
