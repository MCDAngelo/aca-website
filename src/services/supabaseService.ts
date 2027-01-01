import { supabase } from '../supabase';
import { MediaItem, FamilyMember, Year, Recommendation } from '../types';

// ─── Auth ────────────────────────────────────────────────────────────────────

export const signInWithGoogle = async () => {
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google' });
  if (error) throw error;
  return data;
};

export const signOut = async () => {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
};

export const getCurrentUser = async () => {
  const { data: session } = await supabase.auth.getSession();
  if (!session.session) return null;
  const { data: user, error } = await supabase.auth.getUser();
  if (error) throw error;
  return user;
};

// ─── Media Items ─────────────────────────────────────────────────────────────

export const getMediaItems = async (mediaType?: string): Promise<MediaItem[]> => {
  let query = supabase.from('media_items').select('*').order('title');
  if (mediaType) query = query.eq('media_type', mediaType);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
};

export const getMediaItemById = async (id: string): Promise<MediaItem | null> => {
  const { data, error } = await supabase
    .from('media_items')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data;
};

export const createMediaItem = async (item: Partial<MediaItem>): Promise<MediaItem> => {
  const { data, error } = await supabase
    .from('media_items')
    .insert(item)
    .select()
    .single();
  if (error) throw error;
  return data;
};

export const updateMediaItem = async (
  id: string,
  item: Partial<MediaItem>
): Promise<MediaItem> => {
  const { data, error } = await supabase
    .from('media_items')
    .update(item)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
};

// Also deletes the item's recommendations (ON DELETE CASCADE).
// Only admins may delete; RLS blocks others silently (no error, zero rows),
// so check that a row actually went.
export const deleteMediaItem = async (id: string): Promise<void> => {
  const { data, error } = await supabase
    .from('media_items')
    .delete()
    .eq('id', id)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Item was not deleted. Only admins can delete items.');
  }
};

// ─── Family Members ───────────────────────────────────────────────────────────

export const getFamilyMembers = async (): Promise<FamilyMember[]> => {
  const { data, error } = await supabase
    .from('family_members')
    .select('*')
    .order('name');
  if (error) throw error;
  return data || [];
};

export const getFamilyMemberById = async (id: string): Promise<FamilyMember | null> => {
  const { data, error } = await supabase
    .from('family_members')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data;
};

// ─── Years ────────────────────────────────────────────────────────────────────

export const getYears = async (): Promise<Year[]> => {
  const { data, error } = await supabase
    .from('years')
    .select('*')
    .order('academic_year', { ascending: false });
  if (error) throw error;
  return data || [];
};

export const getActiveYear = async (): Promise<Year | null> => {
  const { data, error } = await supabase
    .from('years')
    .select('*')
    .eq('is_active', true)
    .single();
  if (error) throw error;
  return data;
};

// ─── Releasing picks ─────────────────────────────────────────────────────────

export class NothingChangedError extends Error {
  constructor(
    message = 'Nothing was changed. You may not have permission, or it was already done.'
  ) {
    super(message);
    this.name = 'NothingChangedError';
    Object.setPrototypeOf(this, NothingChangedError.prototype);
  }
}

// RLS blocks a forbidden update silently (no error, zero rows), so count
// the rows that came back.
const requireChangedRows = ({ data, error }: { data: unknown[] | null; error: unknown }) => {
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new NothingChangedError();
  }
};

// Releasing only matches rows that are still hidden, so a repeat can't
// replace the original release date.
const release = async (table: 'recommendations' | 'years', id: string): Promise<void> => {
  requireChangedRows(
    await supabase
      .from(table)
      .update({ released_at: new Date().toISOString() })
      .eq('id', id)
      .is('released_at', null)
      .select('id')
  );
};

const unrelease = async (table: 'recommendations' | 'years', id: string): Promise<void> => {
  requireChangedRows(
    await supabase.from(table).update({ released_at: null }).eq('id', id).select('id')
  );
};

export const releasePick = (id: string): Promise<void> => release('recommendations', id);

export const hidePick = (id: string): Promise<void> => unrelease('recommendations', id);

export const releaseMyPicks = async (yearId: string, memberId: string): Promise<void> => {
  requireChangedRows(
    await supabase
      .from('recommendations')
      .update({ released_at: new Date().toISOString() })
      .eq('year_id', yearId)
      .eq('family_member_id', memberId)
      .is('released_at', null)
      .select('id')
  );
};

export const releaseYear = (yearId: string): Promise<void> => release('years', yearId);

export const unreleaseYear = (yearId: string): Promise<void> => unrelease('years', yearId);

// ─── Duplicate titles (admin only) ───────────────────────────────────────────

// Moves every pick of dropId to keepId, then deletes dropId.
export const mergeMediaItems = async (keepId: string, dropId: string): Promise<void> => {
  const { error } = await supabase.rpc('merge_media_items', {
    p_keep_id: keepId,
    p_drop_id: dropId,
  });
  if (error) throw error;
};

export const getNotDuplicates = async (): Promise<{ item_a: string; item_b: string }[]> => {
  const { data, error } = await supabase
    .from('media_item_not_duplicates')
    .select('item_a, item_b');
  if (error) throw error;
  return data || [];
};

export const markNotDuplicates = async (idA: string, idB: string): Promise<void> => {
  // The table stores each pair once, smaller id first
  const [item_a, item_b] = [idA, idB].sort();
  const { error } = await supabase
    .from('media_item_not_duplicates')
    .insert({ item_a, item_b });
  // Already marked is what the caller wanted
  if (error && error.code !== UNIQUE_VIOLATION) throw error;
};

// ─── Recommendations ─────────────────────────────────────────────────────────

const RECOMMENDATION_SELECT = `
  *,
  media_item:media_items(*),
  family_member:family_members(*),
  year:years(*)
`;

export class DuplicateRecommendationError extends Error {
  constructor(message = 'Recommendation already exists for this item and year') {
    super(message);
    this.name = 'DuplicateRecommendationError';
    Object.setPrototypeOf(this, DuplicateRecommendationError.prototype);
  }
}

const UNIQUE_VIOLATION = '23505';

const toRecommendationError = (error: { code?: string }) =>
  error.code === UNIQUE_VIOLATION ? new DuplicateRecommendationError() : error;

export const getRecommendations = async (): Promise<Recommendation[]> => {
  const { data, error } = await supabase
    .from('recommendations')
    .select(RECOMMENDATION_SELECT)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
};

export const getRecommendationsByYear = async (yearId: string): Promise<Recommendation[]> => {
  const { data, error } = await supabase
    .from('recommendations')
    .select(RECOMMENDATION_SELECT)
    .eq('year_id', yearId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
};

export const getRecommendationsByMediaItem = async (
  mediaItemId: string
): Promise<Recommendation[]> => {
  const { data, error } = await supabase
    .from('recommendations')
    .select(RECOMMENDATION_SELECT)
    .eq('media_item_id', mediaItemId);
  if (error) throw error;
  return (data || []).sort((a: Recommendation, b: Recommendation) => {
    const ay = a.year?.academic_year;
    const by = b.year?.academic_year;
    if (ay && by) return by.localeCompare(ay);
    if (ay) return -1;
    if (by) return 1;
    return 0;
  });
};

export const createRecommendation = async (
  rec: Partial<Recommendation>
): Promise<Recommendation> => {
  const { data, error } = await supabase
    .from('recommendations')
    .insert(rec)
    .select(RECOMMENDATION_SELECT)
    .single();
  if (error) throw toRecommendationError(error);
  return data;
};

export const createRecommendations = async (
  rows: Partial<Recommendation>[]
): Promise<Recommendation[]> => {
  const { data, error } = await supabase
    .from('recommendations')
    .insert(rows)
    .select(RECOMMENDATION_SELECT);
  if (error) throw error;
  return data || [];
};

export const updateRecommendation = async (
  id: string,
  rec: Partial<Recommendation>
): Promise<Recommendation> => {
  const { data, error } = await supabase
    .from('recommendations')
    .update(rec)
    .eq('id', id)
    .select(RECOMMENDATION_SELECT)
    .single();
  if (error) throw toRecommendationError(error);
  return data;
};

export const deleteRecommendation = async (id: string): Promise<void> => {
  const { error } = await supabase.from('recommendations').delete().eq('id', id);
  if (error) throw error;
};
