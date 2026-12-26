import React, { useEffect, useRef, useState } from 'react';

interface OpeningOverlayProps {
  sceneReady: boolean;
  onComplete: () => void;
}

export const OpeningOverlay: React.FC<OpeningOverlayProps> = ({ sceneReady, onComplete }) => {
  const [phase, setPhase] = useState<'line' | 'wave' | 'word' | 'wipe' | 'done'>('line');
  const logoRef = useRef<HTMLDivElement | null>(null);
  const [travel, setTravel] = useState<string>();
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const t1 = setTimeout(() => setPhase('wave'), 320);
    const t2 = setTimeout(() => setPhase('word'), 950);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  useEffect(() => {
    if (!sceneReady || phase !== 'word') return;
    const t3 = setTimeout(() => setPhase('wipe'), 450);
    return () => clearTimeout(t3);
  }, [sceneReady, phase]);

  useEffect(() => {
    if (phase !== 'wipe') return;
    // Fly from the middle of the page on to the logo in the top bar
    const from = logoRef.current?.getBoundingClientRect();
    const to = document.querySelector('.corner-logo svg')?.getBoundingClientRect();
    if (from && to) {
      const dx = to.left - from.left;
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      setTravel(`translate(${dx}px, ${dy}px) scale(${to.width / 62})`);
    }
    const t4 = setTimeout(() => {
      setPhase('done');
      onCompleteRef.current();
    }, 1000);
    return () => clearTimeout(t4);
  }, [phase]);

  if (phase === 'done') return null;

  return (
    <div
      className={`opening-overlay ${phase === 'wipe' ? 'opening-overlay--wipe' : ''}`}
      aria-hidden="true"
    >
      <div className="opening-paper">
      {/* Curved wave edge at top of wiping paper */}
      <svg
        className="opening-wave-edge"
        viewBox="0 0 1440 120"
        preserveAspectRatio="none"
      >
        <path
          d="M0,64 C280,18 520,96 760,54 C1020,10 1240,78 1440,36 L1440,120 L0,120 Z"
          fill="#FAF9F6"
        />
      </svg>
      </div>

      <div className="opening-center">
        <div
          ref={logoRef}
          className={`opening-logo opening-logo--${phase}`}
          style={{ transform: travel }}
        >
          <svg
            width="62"
            height="34"
            viewBox="0 0 62 34"
            fill="none"
            className="opening-mark"
          >
            {/* Pink sun dot */}
            <circle
              cx="31"
              cy="9"
              r="3.2"
              fill="#D92B6B"
              className="opening-dot"
            />
            {/* Line morphing into two waves */}
            <path
              d={
                phase === 'line'
                  ? 'M4 26 C13 26 16 26 22 26 C27 26 28 26 31 26 C34 26 35 26 40 26 C46 26 49 26 58 26'
                  : 'M4 27 C13 27 16 8 22 8 C27 8 28 21 31 21 C34 21 35 8 40 8 C46 8 49 27 58 27'
              }
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
              style={{ transition: 'd 0.7s cubic-bezier(0.22, 1, 0.36, 1)' }}
            />
          </svg>
          <span className="opening-wordmark">MIRAVANE</span>
        </div>
      </div>
    </div>
  );
};
