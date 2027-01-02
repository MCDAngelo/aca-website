import React from 'react';
import { useReleaseActions } from '../hooks/useReleaseActions';
import { isPickReleased } from '../utils/pickRelease';
import { Recommendation } from '../types';

interface PickReleaseControlProps {
  rec: Recommendation;
  isOwner: boolean;
}

// The owner's switch for one pick. Once the year is released there is nothing
// left to choose.
const PickReleaseControl: React.FC<PickReleaseControlProps> = ({ rec, isOwner }) => {
  const { releasePick, hidePick } = useReleaseActions();
  if (!isOwner || rec.year?.released_at) return null;

  const released = isPickReleased(rec);
  const action = released ? hidePick : releasePick;

  return (
    <>
      {!released && (
        <span className="px-2 py-1 text-xs rounded-full bg-library-brown text-library-cream">
          Hidden
        </span>
      )}
      <button
        type="button"
        onClick={() => action.mutate(rec.id)}
        disabled={releasePick.isPending || hidePick.isPending}
        className="min-h-[44px] text-library-teal hover:underline disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {released ? 'Hide again' : 'Release'}
      </button>
    </>
  );
};

export default PickReleaseControl;
