import React from 'react';
import { roomThumb } from '../data/resortData';
import { RoomData, VillaData } from '../types';

interface RoomOverlayProps {
  villa: VillaData;
  activeRoom: RoomData;
  cameraYaw: number;
  onSelectRoom: (room: RoomData) => void;
  onBackToVilla: () => void;
}

export const RoomOverlay: React.FC<RoomOverlayProps> = ({
  villa,
  activeRoom,
  cameraYaw,
  onSelectRoom,
  onBackToVilla,
}) => {
  const coneDeg = (cameraYaw * 180) / Math.PI;
  const [rx, ry, rw, rh] = activeRoom.planRect;
  const cx = 3 + (rx + rw / 2) * 114;
  const cy = 3 + (ry + rh / 2) * 70;

  return (
    <>
      <button className="back-link" onClick={onBackToVilla}>
        ← Back to {villa.name}
      </button>

      {/* Bottom-left room title */}
      <div className="room-caption">
        <h1 className="room-caption__title">{activeRoom.name}</h1>
        <p className="room-caption__sub">{activeRoom.subtitle}</p>
      </div>

      {/* Bottom-center room strip */}
      <div className="room-strip" role="navigation" aria-label="Villa rooms">
        {villa.rooms.map((room) => {
          const isActive = room.id === activeRoom.id;
          return (
            <button
              key={room.id}
              className={`room-strip__item ${isActive ? 'is-active' : ''}`}
              onClick={() => onSelectRoom(room)}
            >
              <div
                className="room-strip__thumb"
                style={{ backgroundColor: room.thumbTint, backgroundImage: roomThumb(room) }}
              />
              <span className="room-strip__label">{room.name}</span>
            </button>
          );
        })}
      </div>

      {/* Corner floorplan with live view cone */}
      <div className="floorplan-box" aria-label="Floor plan">
        <svg viewBox="0 0 120 76" className="floorplan-box__svg">
          {/* Only this floor: both floors share the same outline */}
          {villa.rooms.filter((r) => r.floor === activeRoom.floor).map((room) => {
            const [x, y, w, h] = room.planRect;
            const isAct = room.id === activeRoom.id;
            return (
              <rect
                key={room.id}
                x={3 + x * 114}
                y={3 + y * 70}
                width={w * 114}
                height={h * 70}
                fill={isAct ? 'rgba(230, 110, 160, 0.72)' : 'rgba(16, 43, 43, 0.22)'}
                style={{ cursor: 'pointer' }}
                onClick={() => onSelectRoom(room)}
              />
            );
          })}
          {/* Glass to the sea is a thin line, walls are thick with gaps for doors */}
          <path d="M 3 3 H 117" stroke="#FFFFFF" strokeWidth="0.7" strokeOpacity="0.8" />
          <path
            d={`M 3 3 V 73 H 117 V 3 M 3 47.8 H 44 M 53 47.8 H 69 M 78 47.8 H 117 M 60 47.8 V 73 ${
              villa.isLarge || activeRoom.floor === 'upstairs' ? 'M 60 3 V 47.8' : 'M 60 3 V 7'
            }`}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.8"
          />
          {/* Live view cone */}
          <g transform={`translate(${cx}, ${cy}) rotate(${-coneDeg})`}>
            <path d="M 0 0 L -9 -18 A 20 20 0 0 1 9 -18 Z" fill="rgba(246, 201, 103, 0.72)" />
            <circle cx="0" cy="0" r="2.2" fill="#F6C967" />
          </g>
        </svg>
      </div>
    </>
  );
};
