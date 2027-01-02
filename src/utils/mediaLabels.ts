import { ItemMetadata, MediaItem, MediaType, isMusicMetadata, isOtherMetadata } from '../types';

export const MEDIA_TYPE_LABELS: Record<MediaType, string> = {
  book: 'Book',
  film_tv: 'Film / TV',
  music: 'Music',
  podcast: 'Podcast',
  generic: 'Other',
};

// The plural names used to browse by type, in tab order.
export const MEDIA_TYPE_TABS: { value: MediaType; label: string }[] = [
  { value: 'book', label: 'Books' },
  { value: 'film_tv', label: 'Films & TV' },
  { value: 'music', label: 'Music' },
  { value: 'podcast', label: 'Podcasts' },
  { value: 'generic', label: 'Other' },
];

// Tells an album apart from a song in search results; null for anything else.
export const getMusicKindLabel = (metadata: ItemMetadata | undefined): string | null => {
  if (!isMusicMetadata(metadata) || !metadata.music_kind) return null;
  if (metadata.music_kind === 'album') return 'Album';
  return metadata.album ? `Song from ${metadata.album}` : 'Song';
};

export const getMediaBadgeLabel =(item: Pick<MediaItem, 'media_type' | 'metadata'>): string => {
  if (item.media_type === 'generic' && isOtherMetadata(item.metadata)) {
    const kind = item.metadata.kind?.trim();
    if (kind) return kind;
  }
  return MEDIA_TYPE_LABELS[item.media_type];
};
