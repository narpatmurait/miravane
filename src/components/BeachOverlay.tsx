import React from 'react';
import { BeachSpotData } from '../types';

interface BeachOverlayProps {
  spot: BeachSpotData;
  onBackToBay: () => void;
}

export const BeachOverlay: React.FC<BeachOverlayProps> = ({ spot, onBackToBay }) => {
  return (
    <>
      <button className="back-link" onClick={onBackToBay}>
        ← Back to the bay
      </button>

      <div className="beach-caption">
        <h1 className="beach-caption__title">{spot.name}</h1>
        <p className="beach-caption__sub">{spot.subtitle}</p>
      </div>
    </>
  );
};
