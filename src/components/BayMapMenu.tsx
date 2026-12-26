import React from 'react';
import { BEACH_SPOTS, VILLAS } from '../data/resortData';
import { BeachSpotId, ViewMode, VillaId } from '../types';

interface BayMapMenuProps {
  mode: ViewMode;
  selectedVillaId: VillaId;
  hoveredVillaId: VillaId | null;
  activeBeachSpotId: BeachSpotId;
  mapConeAngle: number;
  cameraX: number;
  onSelectVilla: (id: VillaId) => void;
  onHoverVilla: (id: VillaId | null) => void;
  onSelectBeachSpot: (id: BeachSpotId) => void;
}

/** Height of the drawn shoreline (the curve below) at map position x */
function shoreY(x: number): number {
  const t = (x - 28) / 424;
  return 40 + 128 * t * (1 - t);
}

const onKeyActivate = (action: () => void) => (e: React.KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    action();
  }
};

export const BayMapMenu: React.FC<BayMapMenuProps> = ({
  mode,
  selectedVillaId,
  hoveredVillaId,
  activeBeachSpotId,
  mapConeAngle,
  cameraX,
  onSelectVilla,
  onHoverVilla,
  onSelectBeachSpot,
}) => {
  // Light cone origin on the SVG map
  const activeSpot =
    mode === 'beach' ? BEACH_SPOTS.find((b) => b.id === activeBeachSpotId) : null;
  const coneX = activeSpot ? activeSpot.mapPos[0] * 480 : Math.max(36, Math.min(444, 235 - cameraX * 2.56));
  const coneY = activeSpot ? activeSpot.mapPos[1] * 110 : shoreY(coneX) - 8;
  const coneDeg = (mapConeAngle * 180) / Math.PI;

  return (
    <div className="bay-map" role="navigation" aria-label="Bay map">
      <svg viewBox="0 0 480 134" className="bay-map__svg">
        {/* Curved shoreline */}
        <path
          d="M 28 40 Q 240 104 452 40"
          fill="none"
          stroke="rgba(255,255,255,0.85)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        {/* Dotted boardwalk */}
        <path
          d="M 60 66 Q 240 106 420 66"
          fill="none"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="1.2"
          strokeDasharray="2.5 3.5"
        />

        {/* Camera view cone */}
        <g transform={`translate(${coneX}, ${coneY}) rotate(${coneDeg})`}>
          <path
            d="M 0 0 L -14 -26 A 30 30 0 0 1 14 -26 Z"
            fill="rgba(246, 201, 103, 0.42)"
          />
          <circle cx="0" cy="0" r="2.6" fill="#F6C967" />
        </g>

        {/* 4 Beach viewpoints */}
        {BEACH_SPOTS.map((spot) => {
          const sx = spot.mapPos[0] * 480;
          const sy = spot.mapPos[1] * 110;
          // Labels at the crowded right end sit beside their dot
          const beside = spot.id === 'jetty' || spot.id === 'dune-path';
          const isActive = mode === 'beach' && activeBeachSpotId === spot.id;
          return (
            <g
              key={spot.id}
              className="bay-map__spot"
              role="button"
              tabIndex={0}
              aria-label={spot.name}
              onClick={() => onSelectBeachSpot(spot.id)}
              onKeyDown={onKeyActivate(() => onSelectBeachSpot(spot.id))}
              style={{ cursor: 'pointer' }}
            >
              <circle cx={sx} cy={sy} r={14} fill="transparent" />
              <circle
                cx={sx}
                cy={sy}
                r={isActive ? 4.2 : 3.2}
                fill={isActive ? '#FF8FBC' : 'rgba(16, 43, 43, 0.45)'}
                stroke={isActive ? '#FFFFFF' : 'rgba(255,255,255,0.9)'}
                strokeWidth="1.4"
              />
              <text
                x={beside ? sx + 9 : spot.id === 'waters-edge' ? sx - 6 : sx}
                y={beside ? sy + 3.5 : sy - 9}
                textAnchor={beside ? 'start' : 'middle'}
                className={`bay-map__spot-label ${isActive ? 'is-active' : ''}`}
              >
                {spot.name}
              </text>
            </g>
          );
        })}

        {/* 5 Villas along the bottom arc */}
        {VILLAS.map((v) => {
          const vx = v.mapPos[0] * 480;
          const vy = 104 + (v.mapPos[1] - 0.72) * 60;
          const isHovered = hoveredVillaId === v.id;
          const isSelected = mode === 'villa' && selectedVillaId === v.id;
          const active = isHovered || isSelected;
          return (
            <g
              key={v.id}
              transform={`translate(${vx}, ${vy})`}
              className="bay-map__villa"
              role="button"
              tabIndex={0}
              aria-label={`Villa ${v.name}`}
              onClick={() => onSelectVilla(v.id)}
              onKeyDown={onKeyActivate(() => onSelectVilla(v.id))}
              onMouseEnter={() => onHoverVilla(v.id)}
              onMouseLeave={() => onHoverVilla(null)}
              style={{ cursor: 'pointer' }}
            >
              <rect x="-30" y="-10" width="60" height="32" fill="transparent" />
              {/* House silhouette */}
              <path
                d={
                  v.isLarge
                    ? 'M -10 4 L -10 -1 L 0 -6 L 10 -1 L 10 4 Z'
                    : 'M -8 4 L -8 -1 L -3 -5 L 0 -2 L 3 -5 L 8 -1 L 8 4 Z'
                }
                fill={active ? '#FF8FBC' : '#FFFFFF'}
                style={{ transition: 'fill 0.2s ease' }}
              />
              <text
                x="0"
                y="16"
                textAnchor="middle"
                className={`bay-map__villa-label ${active ? 'is-active' : ''}`}
              >
                {v.name}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
