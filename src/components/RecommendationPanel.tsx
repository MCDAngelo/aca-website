import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getRecommendationsByMediaItem,
  createRecommendation,
  updateRecommendation,
  deleteRecommendation,
  getYears,
  DuplicateRecommendationError,
} from '../services/supabaseService';
import { useAuth } from '../context/AuthContext';
import { handleError, showSuccess } from '../utils/errorHandler';
import Button from './Button';
import PickBadge from './PickBadge';
import PickReleaseControl from './PickReleaseControl';

interface RecommendationPanelProps {
  mediaItemId: string;
  startOpen?: boolean;
}

const RecommendationPanel: React.FC<RecommendationPanelProps> = ({
  mediaItemId,
  startOpen = false,
}) => {
  const { familyMember, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(startOpen);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [chosenYearId, setChosenYearId] = useState<string | null>(null);
  const [isMainPick, setIsMainPick] = useState(false);
  const [notes, setNotes] = useState('');
  const [duplicateMessage, setDuplicateMessage] = useState<string | null>(null);

  const { data: recommendations = [] } = useQuery({
    queryKey: ['recommendations', 'media_item', mediaItemId],
    queryFn: () => getRecommendationsByMediaItem(mediaItemId),
  });
  const { data: years = [] } = useQuery({ queryKey: ['years'], queryFn: getYears });

  const yearId =
    chosenYearId ?? years.find((y) => y.is_active)?.id ?? years[0]?.id ?? '';

  const selectedYear = years.find((y) => y.id === yearId);
  const editingRec = recommendations.find((r) => r.id === editingId);
  const yearChanged = !!editingRec && editingRec.year_id !== yearId;
  // A pick released by itself stays released unless it moves to another year
  const visibleOnSave =
    !!selectedYear?.released_at || (!yearChanged && !!editingRec?.released_at);

  // An admin can't move someone else's pick to an unreleased year: it would be
  // hidden from them, and the database refuses that
  const yearOptions =
    editingRec && editingRec.family_member_id !== familyMember?.id
      ? years.filter((y) => y.released_at || y.id === editingRec.year_id)
      : years;

  // A save or delete can also change whether the title itself is visible
  const refreshPicks = () => {
    queryClient.invalidateQueries({ queryKey: ['recommendations'] });
    queryClient.invalidateQueries({ queryKey: ['media_items'] });
    queryClient.invalidateQueries({ queryKey: ['media_item'] });
  };

  const closeForm = () => {
    setOpen(false);
    setEditingId(null);
    setChosenYearId(null);
    setIsMainPick(false);
    setNotes('');
    setDuplicateMessage(null);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editingId) {
        return updateRecommendation(editingId, {
          year_id: yearId,
          is_main_pick: isMainPick,
          notes,
          // A pick moved to another year starts out hidden again
          ...(yearChanged && { released_at: null }),
        });
      }
      return createRecommendation({
        media_item_id: mediaItemId,
        family_member_id: familyMember?.id,
        year_id: yearId,
        is_main_pick: isMainPick,
        notes: notes.trim() || undefined,
      });
    },
    onSuccess: () => {
      refreshPicks();
      showSuccess('Recommendation saved');
      closeForm();
    },
    onError: (error) => {
      if (error instanceof DuplicateRecommendationError) {
        const label = years.find((y) => y.id === yearId)?.academic_year ?? '';
        setDuplicateMessage(
          `You've already recommended this for ${label}. Edit your existing one instead.`
        );
        return;
      }
      handleError(error, 'Failed to save recommendation. Please try again.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteRecommendation(id),
    onSuccess: refreshPicks,
    onError: (error) =>
      handleError(error, 'Failed to delete recommendation. Please try again.'),
  });

  const startEdit = (rec: (typeof recommendations)[number]) => {
    setEditingId(rec.id);
    setChosenYearId(rec.year_id);
    setIsMainPick(rec.is_main_pick);
    setNotes(rec.notes ?? '');
    setDuplicateMessage(null);
    setOpen(true);
  };

  const handleDelete = (id: string) => {
    if (window.confirm('Delete this recommendation?')) deleteMutation.mutate(id);
  };

  const toggleClass = (active: boolean) =>
    `px-3 py-1 rounded-md text-sm border ${
      active
        ? 'bg-library-brown text-library-cream border-library-brown'
        : 'bg-white text-gray-700 border-gray-300'
    }`;

  return (
    <div className="mt-8 border-t border-library-wood pt-6">
      <h3 className="text-lg font-semibold text-library-brown mb-3">Recommendations</h3>

      {recommendations.length === 0 ? (
        <p className="text-sm text-gray-500 mb-4">No recommendations yet.</p>
      ) : (
        <ul className="space-y-3 mb-4">
          {recommendations.map((rec) => {
            const canEdit = !!familyMember && (rec.family_member_id === familyMember.id || isAdmin);
            return (
              <li key={rec.id} className="text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-gray-800">{rec.family_member?.name}</span>
                  <span className="text-gray-500">{rec.year?.academic_year}</span>
                  <PickBadge isMainPick={rec.is_main_pick} />
                  <PickReleaseControl
                    rec={rec}
                    isOwner={rec.family_member_id === familyMember?.id}
                  />
                  {canEdit && (
                    <span className="ml-auto flex gap-2">
                      <button
                        type="button"
                        onClick={() => startEdit(rec)}
                        className="text-library-teal hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(rec.id)}
                        className="text-library-burgundy hover:underline"
                      >
                        Delete
                      </button>
                    </span>
                  )}
                </div>
                {rec.notes && <p className="text-gray-700 mt-1">{rec.notes}</p>}
              </li>
            );
          })}
        </ul>
      )}

      {familyMember && !open && <Button onClick={() => setOpen(true)}>Recommend this</Button>}

      {familyMember && open && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
        >
          <div>
            <label htmlFor="rec-year" className="block text-sm font-medium text-gray-700 mb-1">
              Year
            </label>
            <select
              id="rec-year"
              value={yearId}
              onChange={(e) => {
                setChosenYearId(e.target.value);
                setDuplicateMessage(null);
              }}
              className="border border-gray-300 rounded-md px-3 py-2 text-sm"
            >
              {yearOptions.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.academic_year}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className={toggleClass(!isMainPick)}
              onClick={() => setIsMainPick(false)}
            >
              Honourable mention
            </button>
            <button
              type="button"
              className={toggleClass(isMainPick)}
              onClick={() => setIsMainPick(true)}
            >
              Main pick
            </button>
          </div>
          <div>
            <label htmlFor="rec-notes" className="block text-sm font-medium text-gray-700 mb-1">
              Notes
            </label>
            <textarea
              id="rec-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
            />
          </div>
          {selectedYear && (
            <p className="text-sm text-gray-500">
              {visibleOnSave
                ? 'Everyone will see this pick as soon as you save it.'
                : 'This pick will stay hidden until you or an admin releases it.'}
            </p>
          )}
          {duplicateMessage && <p className="text-sm text-library-burgundy">{duplicateMessage}</p>}
          <div className="flex gap-2">
            <Button type="submit" isLoading={saveMutation.isPending} disabled={!yearId}>
              Save
            </Button>
            <Button type="button" variant="outline" onClick={closeForm}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
};

export default RecommendationPanel;
