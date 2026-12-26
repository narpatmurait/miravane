import React from 'react';
import { roomThumb } from '../data/resortData';
import { FloorKey, RoomData, VillaData } from '../types';

interface VillaPanelProps {
  villa: VillaData;
  floor: FloorKey;
  onChangeFloor: (floor: FloorKey) => void;
  onSelectRoom: (room: RoomData) => void;
  onBook: () => void;
  onPrevVilla: () => void;
  onNextVilla: () => void;
  onBack: () => void;
}

export const VillaPanel: React.FC<VillaPanelProps> = ({
  villa,
  floor,
  onChangeFloor,
  onSelectRoom,
  onBook,
  onPrevVilla,
  onNextVilla,
  onBack,
}) => {
  const floorRooms = villa.rooms.filter((r) => r.floor === floor);

  return (
    <>
      <button className="back-link" onClick={onBack}>
        ← Back to the bay
      </button>

      <aside className="villa-panel">
        <h1 className="villa-panel__title">{villa.name}</h1>
        <p className="villa-panel__tagline">{villa.tagline}</p>
        <p className="villa-panel__desc">{villa.description}</p>

        {/* House-shaped floor switch */}
        <div className="floor-switch">
          <svg
            width="96"
            height="58"
            viewBox="0 0 96 58"
            className="floor-switch__house"
          >
            {/* Gable roof */}
            <path
              d={villa.isLarge ? 'M 4 20 L 48 2 L 92 20' : 'M 4 20 L 26 4 L 46 18 L 50 18 L 70 4 L 92 20'}
              fill="none"
              stroke="rgba(255,255,255,0.85)"
              strokeWidth="1.5"
            />
            <path d="M 2 55 H 94" stroke="#FFFFFF" strokeWidth="1.5" />
            {/* Upstairs box */}
            <rect
              x="10"
              y="22"
              width="76"
              height="16"
              fill={floor === 'upstairs' ? '#FF8FBC' : 'rgba(255,255,255,0.16)'}
              style={{ cursor: 'pointer', transition: 'fill 0.25s ease' }}
              onClick={() => onChangeFloor('upstairs')}
            />
            {/* Downstairs box */}
            <rect
              x="10"
              y="38"
              width="76"
              height="16"
              fill={floor === 'downstairs' ? '#FF8FBC' : 'rgba(255,255,255,0.16)'}
              style={{ cursor: 'pointer', transition: 'fill 0.25s ease' }}
              onClick={() => onChangeFloor('downstairs')}
            />
          </svg>

          <div className="floor-switch__labels">
            <button
              className={`floor-switch__btn ${floor === 'upstairs' ? 'is-active' : ''}`}
              onClick={() => onChangeFloor('upstairs')}
            >
              Upstairs
            </button>
            <button
              className={`floor-switch__btn ${floor === 'downstairs' ? 'is-active' : ''}`}
              onClick={() => onChangeFloor('downstairs')}
            >
              Downstairs
            </button>
          </div>
        </div>

        {/* Room thumbnails for current floor */}
        <div className="villa-panel__rooms">
          {floorRooms.map((room) => (
            <button
              key={room.id}
              className="room-thumb-row"
              onClick={() => onSelectRoom(room)}
            >
              <span
                className="room-thumb-row__img"
                style={{ backgroundColor: room.thumbTint, backgroundImage: roomThumb(room) }}
              />
              <span className="room-thumb-row__name">{room.name}</span>
            </button>
          ))}
        </div>

        {/* Book CTA + Prev/Next Villa */}
        <div className="villa-panel__actions">
          <button className="btn-pink" onClick={onBook}>
            Book from ${villa.pricePerNight.toLocaleString()} a night
          </button>
          <div className="villa-panel__arrows">
            <button
              className="btn-icon-square"
              onClick={onPrevVilla}
              aria-label="Previous villa"
            >
              ←
            </button>
            <button
              className="btn-icon-square"
              onClick={onNextVilla}
              aria-label="Next villa"
            >
              →
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
