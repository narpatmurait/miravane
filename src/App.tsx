import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BEACH_SPOTS, VILLAS, VILLA_MAP } from './data/resortData';
import { MiravaneEngine, ProjectedLabel } from './scene/MiravaneEngine';
import { BeachSpotId, FloorKey, ResortState, RoomData, VillaId } from './types';
import { OpeningOverlay } from './components/OpeningOverlay';
import { TimeSlider } from './components/TimeSlider';
import { BayMapMenu } from './components/BayMapMenu';
import { VillaPanel } from './components/VillaPanel';
import { RoomOverlay } from './components/RoomOverlay';
import { BeachOverlay } from './components/BeachOverlay';
import { BookingSheet } from './components/BookingSheet';

const INITIAL_STATE: ResortState = {
  mode: 'bay',
  selectedVillaId: 'miravane',
  hoveredVillaId: null,
  floor: 'downstairs',
  selectedRoomId: 'mv-great-room',
  beachSpotId: 'waters-edge',
  timeOfDay: 0,
  bookingOpen: false,
};

export const App: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MiravaneEngine | null>(null);

  const [state, setState] = useState<ResortState>(INITIAL_STATE);
  const [sceneReady, setSceneReady] = useState(false);
  const [openingDone, setOpeningDone] = useState(false);
  const [villaLabels, setVillaLabels] = useState<ProjectedLabel[]>([]);
  const [roomLabels, setRoomLabels] = useState<ProjectedLabel[]>([]);
  const [cameraYaw, setCameraYaw] = useState(0);
  const [mapConeAngle, setMapConeAngle] = useState(0);
  const [cameraX, setCameraX] = useState(0);

  const selectVilla = useCallback((id: VillaId) => {
    const villa = VILLA_MAP[id];
    const defaultRoom = villa.rooms.find((r) => r.floor === 'downstairs') ?? villa.rooms[0];
    setState((prev) => ({
      ...prev,
      mode: 'villa',
      selectedVillaId: id,
      hoveredVillaId: null,
      floor: 'downstairs',
      selectedRoomId: defaultRoom.id,
    }));
  }, []);

  // Booking another villa keeps room and floor in step with it
  const selectBookingVilla = useCallback((id: VillaId) => {
    setState((prev) => {
      if (prev.selectedVillaId === id) return prev;
      const { rooms } = VILLA_MAP[id];
      const room = rooms.find((r) => r.floor === prev.floor) ?? rooms[0];
      return { ...prev, selectedVillaId: id, floor: room.floor, selectedRoomId: room.id };
    });
  }, []);

  const closeBooking = useCallback(() => setState((prev) => ({ ...prev, bookingOpen: false })), []);

  const selectRoom = useCallback((room: RoomData) => {
    setState((prev) => ({
      ...prev,
      mode: 'room',
      floor: room.floor,
      selectedRoomId: room.id,
    }));
  }, []);

  const selectBeachSpot = useCallback((spotId: BeachSpotId) => {
    setState((prev) => ({
      ...prev,
      mode: 'beach',
      hoveredVillaId: null,
      beachSpotId: spotId,
    }));
  }, []);

  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new MiravaneEngine(mountRef.current, INITIAL_STATE, {
      onHoverVilla: (id) => setState((prev) => ({ ...prev, hoveredVillaId: id })),
      onSelectVilla: selectVilla,
      onSelectRoom: (roomId) => {
        setState((prev) => ({ ...prev, mode: 'room', selectedRoomId: roomId }));
      },
      onCameraUpdate: (yaw, coneAngle, camX) => {
        setCameraX(camX);
        setCameraYaw(yaw);
        setMapConeAngle(coneAngle);
      },
      onLabelsUpdate: (vLabels, rLabels) => {
        setVillaLabels(vLabels);
        setRoomLabels(rLabels);
      },
      onReady: () => setSceneReady(true),
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [selectVilla]);

  useEffect(() => {
    engineRef.current?.setState(state);
  }, [state]);

  const activeVilla = VILLA_MAP[state.selectedVillaId];
  const activeRoom =
    activeVilla.rooms.find((r) => r.id === state.selectedRoomId) ?? activeVilla.rooms[0];
  const activeBeachSpot =
    BEACH_SPOTS.find((b) => b.id === state.beachSpotId) ?? BEACH_SPOTS[0];

  const stepVilla = (dir: -1 | 1) => {
    const idx = VILLAS.findIndex((v) => v.id === state.selectedVillaId);
    const next = VILLAS[(idx + dir + VILLAS.length) % VILLAS.length];
    selectVilla(next.id);
  };

  return (
    <div className="app-root">
      {/* 3D WebGL Canvas */}
      <div ref={mountRef} className="canvas-mount" />

      {/* Subtle vignette for text legibility */}
      <div className="vignette" aria-hidden="true" />

      {/* Top Bar: Corner Logo + Time Slider + Book a Stay */}
      <header className={`top-bar ${openingDone ? 'is-visible' : ''}`}>
        <button
          className="corner-logo"
          onClick={() => setState((prev) => ({ ...prev, mode: 'bay', bookingOpen: false }))}
          aria-label="Miravane home"
        >
          <svg width="48" height="26" viewBox="0 0 62 34" fill="none">
            <circle cx="31" cy="9" r="3.2" fill="#FF8FBC" />
            <path
              d="M4 27 C13 27 16 8 22 8 C27 8 28 21 31 21 C34 21 35 8 40 8 C46 8 49 27 58 27"
              stroke="#FFFFFF"
              strokeWidth="2.2"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
          <span>MIRAVANE</span>
        </button>

        <div className="top-bar__right">
          <TimeSlider
            value={state.timeOfDay}
            onChange={(val) => setState((prev) => ({ ...prev, timeOfDay: val }))}
          />
          <button
            className="btn-pink btn-pink--top"
            onClick={() => setState((prev) => ({ ...prev, bookingOpen: true }))}
          >
            Book a stay
          </button>
        </div>
      </header>

      {/* Floating 3D Villa Name Labels in Bay Mode */}
      {state.mode === 'bay' &&
        villaLabels.map((lbl) => {
          if (!lbl.visible) return null;
          const v = VILLA_MAP[lbl.id as VillaId];
          const isHovered = state.hoveredVillaId === v.id;
          return (
            <button
              key={v.id}
              className={`floating-villa-label ${isHovered ? 'is-hovered' : ''}`}
              style={{ transform: `translate(${lbl.x}px, ${lbl.y}px) translate(-50%, -100%)` }}
              onClick={() => selectVilla(v.id)}
              onMouseEnter={() => setState((prev) => ({ ...prev, hoveredVillaId: v.id }))}
              onMouseLeave={() => setState((prev) => ({ ...prev, hoveredVillaId: null }))}
            >
              <span className="floating-villa-label__name">{v.name}</span>
              {isHovered && (
                <span className="floating-villa-label__price">
                  ${v.pricePerNight.toLocaleString()} a night
                </span>
              )}
              <span className="floating-villa-label__stem" />
            </button>
          );
        })}

      {/* Floating 3D Room Pills in Dollhouse Mode */}
      {state.mode === 'villa' &&
        roomLabels.map((lbl) => {
          if (!lbl.visible) return null;
          const room = activeVilla.rooms.find((r) => r.id === lbl.id);
          if (!room) return null;
          return (
            <button
              key={room.id}
              className="floating-room-pill"
              style={{ transform: `translate(${lbl.x}px, ${lbl.y}px) translate(-50%, -50%)` }}
              onClick={() => selectRoom(room)}
            >
              {room.name}
            </button>
          );
        })}

      {/* Mode-specific Overlays */}
      {(state.mode === 'bay' || state.mode === 'beach') && (
        <BayMapMenu
          mode={state.mode}
          selectedVillaId={state.selectedVillaId}
          hoveredVillaId={state.hoveredVillaId}
          activeBeachSpotId={state.beachSpotId}
          mapConeAngle={mapConeAngle}
          cameraX={cameraX}
          onSelectVilla={selectVilla}
          onHoverVilla={(id) => setState((prev) => ({ ...prev, hoveredVillaId: id }))}
          onSelectBeachSpot={selectBeachSpot}
        />
      )}

      {state.mode === 'beach' && (
        <BeachOverlay
          spot={activeBeachSpot}
          onBackToBay={() => setState((prev) => ({ ...prev, mode: 'bay' }))}
        />
      )}

      {state.mode === 'villa' && (
        <VillaPanel
          villa={activeVilla}
          floor={state.floor}
          onChangeFloor={(floor: FloorKey) => setState((prev) => ({ ...prev, floor }))}
          onSelectRoom={selectRoom}
          onBook={() => setState((prev) => ({ ...prev, bookingOpen: true }))}
          onPrevVilla={() => stepVilla(-1)}
          onNextVilla={() => stepVilla(1)}
          onBack={() => setState((prev) => ({ ...prev, mode: 'bay' }))}
        />
      )}

      {state.mode === 'room' && (
        <RoomOverlay
          villa={activeVilla}
          activeRoom={activeRoom}
          cameraYaw={cameraYaw}
          onSelectRoom={selectRoom}
          onBackToVilla={() => setState((prev) => ({ ...prev, mode: 'villa' }))}
        />
      )}

      {/* Slide-in Booking Sheet */}
      <BookingSheet
        open={state.bookingOpen}
        selectedVillaId={state.selectedVillaId}
        onSelectVilla={selectBookingVilla}
        onClose={closeBooking}
      />

      {/* Opening Paper-White Animation */}
      <OpeningOverlay
        sceneReady={sceneReady}
        onComplete={() => setOpeningDone(true)}
      />
    </div>
  );
};
