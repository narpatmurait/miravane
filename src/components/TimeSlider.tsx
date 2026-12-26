import React, { useRef } from 'react';

interface TimeSliderProps {
  value: number; // 0 (4:30 PM) to 1 (9:00 PM)
  onChange: (val: number) => void;
}

function formatTimeOfDay(t: number): string {
  // 4:30 PM (16:30) to 9:00 PM (21:00) = 270 minutes
  const totalMins = Math.round(16 * 60 + 30 + t * 270);
  const h24 = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  const h12 = h24 > 12 ? h24 - 12 : h24;
  const mStr = m.toString().padStart(2, '0');
  return `${h12}:${mStr} PM`;
}

export const TimeSlider: React.FC<TimeSliderProps> = ({ value, onChange }) => {
  const trackRef = useRef<SVGSVGElement | null>(null);

  const updateFromClientX = (clientX: number) => {
    const svg = trackRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, ((clientX - rect.left) / rect.width * 120 - 8) / 104)); // same scale as the knob
    onChange(t);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.buttons === 0) return;
    updateFromClientX(e.clientX);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05 }[e.key];
    if (step === undefined && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    if (e.key === 'Home') onChange(0);
    else if (e.key === 'End') onChange(1);
    else onChange(Math.max(0, Math.min(1, value + (step ?? 0))));
  };

  // Arc math: x from 8 to 112, y goes from 6 (sun) down to 26 (moon below horizon line at y=16)
  const knobX = 8 + value * 104;
  const knobY = 6 + Math.pow(value, 1.15) * 20;
  const isNight = value > 0.55;

  return (
    <div className="time-slider" title="Drag to change the hour">
      <svg
        ref={trackRef}
        width="120"
        height="32"
        viewBox="0 0 120 32"
        className="time-slider__svg"
        role="slider"
        tabIndex={0}
        aria-label="Time of day"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
        aria-valuetext={formatTimeOfDay(value)}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
      >
        {/* Horizon line */}
        <line
          x1="8"
          y1="16"
          x2="112"
          y2="16"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="1"
        />
        {/* Sun/moon arc path */}
        <path
          d="M 8 6 Q 60 14 112 26"
          fill="none"
          stroke="rgba(255,255,255,0.55)"
          strokeWidth="1"
          strokeDasharray="2 2.5"
        />
        {/* Active sun/moon dot */}
        <circle
          cx={knobX}
          cy={knobY}
          r={isNight ? 3.8 : 4.4}
          fill={isNight ? '#F4F7FA' : '#F6C967'}
          stroke="rgba(255,255,255,0.7)"
          strokeWidth="1"
        />
      </svg>
      <span className="time-slider__label">{formatTimeOfDay(value)}</span>
    </div>
  );
};
