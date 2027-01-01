import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Button from './Button';
import {
  getNotDuplicates,
  markNotDuplicates,
  mergeMediaItems,
} from '../services/supabaseService';
import { findDuplicatePairs } from '../utils/duplicateTitles';
import { handleError, showSuccess } from '../utils/errorHandler';
import { getMediaBadgeLabel } from '../utils/mediaLabels';
import { isPickReleased } from '../utils/pickRelease';
import { MediaItem, Recommendation, Year } from '../types';

interface DuplicateTitlesProps {
  items: MediaItem[];
  recommendations: Recommendation[];
  years: Year[];
  loadFailed?: boolean; // any of the three above
}

const MERGE_CONFIRM =
  'Merge these two titles? All picks move to the one you keep, and the other is deleted. This cannot be undone.';

const AFFECTED_KEYS = ['media_items', 'media_item', 'recommendations', 'not_duplicates'];

const addedOn = (item: MediaItem) =>
  new Date(item.created_at).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

const DuplicateTitles: React.FC<DuplicateTitlesProps> = ({
  items,
  recommendations,
  years,
  loadFailed = false,
}) => {
  const queryClient = useQueryClient();
  // Pair key to the id of the copy to keep, where it isn't the older one
  const [keepIds, setKeepIds] = useState<Record<string, string>>({});

  const { data: dismissed, isError } = useQuery({
    queryKey: ['not_duplicates'],
    queryFn: getNotDuplicates,
  });

  // Also after a failure, so that a stale list corrects itself.
  // Returned so the buttons stay disabled until the new data is in.
  const refresh = () =>
    Promise.all(AFFECTED_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));

  const merge = useMutation({
    mutationFn: ({ keepId, dropId }: { keepId: string; dropId: string }) =>
      mergeMediaItems(keepId, dropId),
    onSuccess: () => showSuccess('Titles merged.'),
    onError: (error) => handleError(error, 'Failed to merge titles. Please try again.'),
    onSettled: refresh,
  });

  const dismiss = useMutation({
    mutationFn: ({ older, newer }: { older: string; newer: string }) =>
      markNotDuplicates(older, newer),
    onSuccess: () => showSuccess("That pair won't be suggested again."),
    onError: (error) => handleError(error, 'Failed to save. Please try again.'),
    onSettled: refresh,
  });

  const pairs = useMemo(
    () => (dismissed ? findDuplicatePairs(items, recommendations, years, dismissed) : []),
    [items, recommendations, years, dismissed]
  );

  if (!dismissed && !isError && !loadFailed) return null;

  const busy = merge.isPending || dismiss.isPending;

  // Only released picks, so that a hidden one is never mentioned
  const pickers = (itemId: string) =>
    Array.from(
      new Set(
        recommendations
          .filter((r) => r.media_item_id === itemId && isPickReleased(r))
          .map((r) => r.family_member?.name)
          .filter(Boolean)
      )
    ).join(', ');

  const handleMerge = (keep: MediaItem, drop: MediaItem) => {
    if (window.confirm(MERGE_CONFIRM)) merge.mutate({ keepId: keep.id, dropId: drop.id });
  };

  return (
    <div className="mt-8 bg-library-cream border border-library-wood rounded-lg shadow-md p-6">
      <h2 className="text-xl font-bold text-library-brown mb-4">Possible duplicates</h2>
      {loadFailed || !dismissed ? (
        <p className="text-library-burgundy">Couldn't load the list of possible duplicates.</p>
      ) : pairs.length === 0 ? (
        <p className="text-library-saddle">No likely duplicates found.</p>
      ) : (
        <ul className="divide-y divide-library-wood">
          {pairs.map(({ older, newer }) => {
            const key = `${older.id}|${newer.id}`;
            const keepNewer = keepIds[key] === newer.id;
            return (
              <li key={key} className="py-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-3">
                  {[older, newer].map((item) => {
                    const names = pickers(item.id);
                    const age = item === older ? 'older' : 'newer';
                    return (
                      <div key={item.id}>
                        <Link
                          to={`/media/${item.id}`}
                          className="font-bold text-library-teal hover:underline"
                        >
                          {item.title}
                        </Link>
                        <p className="text-sm text-library-saddle">
                          {[item.creator, getMediaBadgeLabel(item)].filter(Boolean).join(' · ')}
                        </p>
                        {names && <p className="text-sm text-library-saddle">Picked by {names}</p>}
                        <p className="text-sm text-library-saddle">
                          {item === older ? 'Older' : 'Newer'} copy, added {addedOn(item)}
                        </p>
                        <label className="mt-1 flex items-center gap-2 text-sm text-library-brown">
                          <input
                            type="radio"
                            name={`keep-${key}`}
                            checked={(item === newer) === keepNewer}
                            onChange={() => setKeepIds((ids) => ({ ...ids, [key]: item.id }))}
                            aria-label={`Keep this one: ${item.title} (${age} copy)`}
                          />
                          Keep this one
                        </label>
                      </div>
                    );
                  })}
                </div>
                <div className="flex gap-3">
                  <Button
                    disabled={busy}
                    onClick={() =>
                      keepNewer ? handleMerge(newer, older) : handleMerge(older, newer)
                    }
                  >
                    Merge
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => dismiss.mutate({ older: older.id, newer: newer.id })}
                  >
                    Not the same
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default DuplicateTitles;
