import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  releasePick,
  hidePick,
  releaseMyPicks,
  releaseYear,
  unreleaseYear,
  NothingChangedError,
} from '../services/supabaseService';
import { handleError } from '../utils/errorHandler';

// Releasing changes which picks and titles are visible
const AFFECTED_KEYS = ['recommendations', 'years', 'media_items', 'media_item'];

const useReleaseMutation = <T>(
  mutationFn: (variables: T) => Promise<void>,
  failureMessage: string
) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onError: (error) =>
      handleError(
        error,
        error instanceof NothingChangedError ? error.message : failureMessage
      ),
    // Also after a failure, so that an out-of-date tab corrects itself.
    // Returned so the mutation stays pending until the new data is in.
    onSettled: () =>
      Promise.all(
        AFFECTED_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key] }))
      ),
  });
};

export const useReleaseActions = () => ({
  releasePick: useReleaseMutation(releasePick, 'Failed to release. Please try again.'),
  hidePick: useReleaseMutation(hidePick, 'Failed to hide. Please try again.'),
  releaseMine: useReleaseMutation(
    ({ yearId, memberId }: { yearId: string; memberId: string }) =>
      releaseMyPicks(yearId, memberId),
    'Failed to release. Please try again.'
  ),
  releaseYear: useReleaseMutation(releaseYear, 'Failed to release. Please try again.'),
  unreleaseYear: useReleaseMutation(unreleaseYear, 'Failed to hide. Please try again.'),
});
