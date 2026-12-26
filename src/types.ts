export type ViewMode = 'bay' | 'villa' | 'room' | 'beach';

export type FloorKey = 'downstairs' | 'upstairs';

export type VillaId = 'saltgrass' | 'driftwood' | 'miravane' | 'coralstone' | 'seagrape';

export type BeachSpotId = 'pool-deck' | 'waters-edge' | 'dune-path' | 'jetty';

export interface RoomData {
  id: string;
  name: string;
  subtitle: string;
  floor: FloorKey;
  /** Local position inside the villa (meters, relative to villa center) */
  localPos: [number, number, number];
  /** Rectangle on the floor plan [x, y, w, h] in 0..1, with the sea at the top */
  planRect: [number, number, number, number];
  /** Accent feature for 3D furnishing */
  feature: 'fireplace' | 'dining' | 'four-poster' | 'sea-bath' | 'daybed' | 'kitchen' | 'main-bed' | 'hanging-chair' | 'bath';
  /** Warm color tone for thumbnail preview */
  thumbTint: string;
}

export interface VillaData {
  id: VillaId;
  name: string;
  tagline: string;
  description: string;
  pricePerNight: number;
  maxGuests: number;
  isLarge?: boolean;
  /** World position on the curved bay [x, y, z] */
  position: [number, number, number];
  /** Rotation Y (radians) facing the bay */
  rotationY: number;
  /** Dimensions [width, depth] in meters */
  footprint: [number, number];
  /** Pool dimensions [length, width] in meters */
  poolSize: [number, number];
  /** Roof style */
  roofStyle: 'gable-slate' | 'hip-thatch' | 'wide-gable' | 'blue-tile' | 'split-timber';
  /** Wall material tone */
  wallColor: string;
  /** Roof material tone */
  roofColor: string;
  /** Normalized position on the bottom bay map [x 0..1, y 0..1] */
  mapPos: [number, number];
  rooms: RoomData[];
}

export interface BeachSpotData {
  id: BeachSpotId;
  name: string;
  subtitle: string;
  position: [number, number, number];
  lookAt: [number, number, number];
  mapPos: [number, number];
}

export interface ResortState {
  mode: ViewMode;
  selectedVillaId: VillaId;
  hoveredVillaId: VillaId | null;
  floor: FloorKey;
  selectedRoomId: string;
  beachSpotId: BeachSpotId;
  /** 0 = 4:30 PM (late afternoon), 1 = 9:00 PM (night) */
  timeOfDay: number;
  bookingOpen: boolean;
}
