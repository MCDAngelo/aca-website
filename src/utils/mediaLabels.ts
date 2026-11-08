import { MediaItem, MediaType, isOtherMetadata } from '../types';

export const MEDIA_TYPE_LABELS: Record<MediaType, string> = {
  book: 'Book',
  film_tv: 'Film / TV',
  music: 'Music',
  podcast: 'Podcast',
  generic: 'Other',
};

export const getMediaBadgeLabel = (item: Pick<MediaItem, 'media_type' | 'metadata'>): string => {
  if (item.media_type === 'generic' && isOtherMetadata(item.metadata)) {
    const kind = item.metadata.kind?.trim();
    if (kind) return kind;
  }
  return MEDIA_TYPE_LABELS[item.media_type];
};
