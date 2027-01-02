import React from 'react';
import Button from './Button';
import { useReleaseActions } from '../hooks/useReleaseActions';
import { Year } from '../types';

interface YearReleaseControlsProps {
  year: Year;
  memberId: string;
  hasHiddenPick: boolean; // the member has an unreleased pick in this year
  isAdmin: boolean;
  onYearChange: () => void; // called just before a confirmed year-wide release or undo starts
}

// The year-wide release buttons, and the note explaining why picks are hidden
const YearReleaseControls: React.FC<YearReleaseControlsProps> = ({
  year,
  memberId,
  hasHiddenPick,
  isAdmin,
  onYearChange,
}) => {
  const { releaseMine, releaseYear, unreleaseYear } = useReleaseActions();
  const isUnreleased = !year.released_at;
  const canReleaseMine = isUnreleased && hasHiddenPick;

  if (!isUnreleased && !isAdmin) return null;

  const confirmReleaseYear = () => {
    if (
      window.confirm(
        `Release everyone's picks for ${year.academic_year}? The whole family will see them straight away.`
      )
    ) {
      onYearChange();
      releaseYear.mutate(year.id);
    }
  };

  const confirmUnreleaseYear = () => {
    if (
      window.confirm(
        `Undo the release for ${year.academic_year}? Picks will be hidden again, except ones people released themselves, which stay visible.`
      )
    ) {
      onYearChange();
      unreleaseYear.mutate(year.id);
    }
  };

  return (
    <div className="mb-6 space-y-3">
      {isUnreleased && (
        <p className="text-library-brown">
          Picks for this year are hidden until they're released. Only you can see your own hidden picks.
        </p>
      )}

      {(canReleaseMine || isAdmin) && (
        <div className="flex flex-wrap gap-2">
          {canReleaseMine && (
            <Button
              variant="outline"
              className="min-h-[44px]"
              isLoading={releaseMine.isPending}
              onClick={() => releaseMine.mutate({ yearId: year.id, memberId })}
            >
              Release all mine
            </Button>
          )}
          {isAdmin && (
            year.released_at ? (
              <Button
                variant="outline"
                className="min-h-[44px]"
                isLoading={unreleaseYear.isPending}
                onClick={confirmUnreleaseYear}
              >
                Undo release
              </Button>
            ) : (
              <Button
                variant="success"
                className="min-h-[44px]"
                isLoading={releaseYear.isPending}
                onClick={confirmReleaseYear}
              >
                Release all picks
              </Button>
            )
          )}
        </div>
      )}
    </div>
  );
};

export default YearReleaseControls;
