import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { MediaItem, MediaType } from '../types';
import Button from './Button';
import ImageUploader from './ImageUploader';
import { uploadBookCover } from '../services/storageService';
import { searchBooks, convertGoogleBookToBook } from '../services/googleBooksApi';
import { searchTmdb, convertTmdbToMediaItem } from '../services/tmdbApi';
import {
  searchMusic,
  convertItunesSongToMediaItem,
  convertItunesAlbumToMediaItem,
  searchPodcasts,
  convertItunesPodcastToMediaItem,
} from '../services/itunesApi';
import { logger } from '../utils/logger';
import { SEARCH_CONFIG } from '../config/constants';

interface MediaFormProps {
  initialData?: Partial<MediaItem>;
  onSubmit: (data: Partial<MediaItem>) => void;
  isLoading: boolean;
}

type FormData = {
  title: string;
  creator: string;
  cover_image: string;
  description: string;
  release_year?: number;
  external_url: string;
};

const MEDIA_TYPES: { value: MediaType; label: string }[] = [
  { value: 'book', label: 'Book' },
  { value: 'film_tv', label: 'Film / TV' },
  { value: 'music', label: 'Music' },
  { value: 'podcast', label: 'Podcast' },
  { value: 'generic', label: 'Special' },
];

const CREATOR_LABEL: Record<MediaType, string> = {
  book: 'Author',
  film_tv: 'Director / Creator',
  music: 'Artist',
  podcast: 'Host / Network',
  generic: 'Creator (optional)',
};

// Runs the search for the selected category and converts results to form values.
const runSearch = async (
  mediaType: MediaType,
  term: string
): Promise<Partial<MediaItem>[]> => {
  switch (mediaType) {
    case 'book':
      return (await searchBooks(term))
        .slice(0, SEARCH_CONFIG.MAX_GOOGLE_BOOKS_RESULTS)
        .map(convertGoogleBookToBook);
    case 'film_tv':
      return (await searchTmdb(term)).slice(0, 5).map(convertTmdbToMediaItem);
    case 'music': {
      const { songs, albums } = await searchMusic(term);
      return [
        ...songs.slice(0, 3).map(convertItunesSongToMediaItem),
        ...albums.slice(0, 3).map(convertItunesAlbumToMediaItem),
      ];
    }
    case 'podcast':
      return (await searchPodcasts(term)).slice(0, 5).map(convertItunesPodcastToMediaItem);
    default:
      return [];
  }
};

const MediaForm: React.FC<MediaFormProps> = ({
  initialData = {},
  onSubmit,
  isLoading,
}) => {
  const isEditing = !!initialData.id;
  const [mediaType, setMediaType] = useState<MediaType>(
    initialData.media_type || 'book'
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<Partial<MediaItem>[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [pendingMetadata, setPendingMetadata] = useState<any>(
    initialData.metadata || {}
  );
  const [pendingExternalId, setPendingExternalId] = useState(
    initialData.external_id || ''
  );

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<FormData>({
    defaultValues: {
      title: initialData.title || '',
      creator: initialData.creator || '',
      cover_image: initialData.cover_image || '',
      description: initialData.description || '',
      release_year: initialData.release_year,
      external_url: initialData.external_url || '',
    },
  });

  const watchedCoverImage = watch('cover_image');
  const watchedTitle = watch('title');

  React.useEffect(() => {
    setImageError(false);
  }, [watchedCoverImage]);

  // Debounced search; `cancelled` drops responses from superseded searches.
  React.useEffect(() => {
    const term = searchTerm.trim();
    if (mediaType === 'generic' || term.length < 3) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }
    let cancelled = false;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const results = await runSearch(mediaType, term);
        if (!cancelled) setSearchResults(results);
      } catch (error) {
        if (!cancelled) logger.error('Search error:', error);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, SEARCH_CONFIG.DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchTerm, mediaType]);

  const fillFromResult = (result: Partial<MediaItem>) => {
    if (result.title) setValue('title', result.title);
    if (result.creator) setValue('creator', result.creator);
    if (result.cover_image) setValue('cover_image', result.cover_image);
    if (result.description) setValue('description', result.description);
    if (result.release_year) setValue('release_year', result.release_year);
    if (result.external_url) setValue('external_url', result.external_url);
    if (result.metadata) setPendingMetadata(result.metadata);
    if (result.external_id) setPendingExternalId(result.external_id);
    setSearchResults([]);
    setSearchTerm('');
  };

  const handleImageUpload = async (file: File) => {
    const tempId = initialData.id || `temp-${Date.now()}`;
    const imageUrl = await uploadBookCover(file, tempId);
    setValue('cover_image', imageUrl);
    return imageUrl;
  };

  const processSubmit = (data: FormData) => {
    onSubmit({
      ...data,
      media_type: mediaType,
      metadata: pendingMetadata,
      external_id: pendingExternalId || undefined,
      external_url: data.external_url || undefined,
      release_year:
        data.release_year === undefined || Number.isNaN(data.release_year)
          ? undefined
          : data.release_year,
    });
  };

  return (
    <form onSubmit={handleSubmit(processSubmit)} className="space-y-6">
      {/* Category picker — hidden when editing an existing item */}
      {!isEditing && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Category*
          </label>
          <div className="flex flex-wrap gap-2">
            {MEDIA_TYPES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setMediaType(value);
                  setSearchResults([]);
                  setSearchTerm('');
                }}
                className={`px-4 py-2 rounded-full text-sm font-medium border transition-all ${
                  mediaType === value
                    ? 'bg-library-teal text-library-cream border-library-teal'
                    : 'bg-white text-library-brown border-library-gold/40 hover:border-library-teal'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search bar — hidden for generic */}
      {mediaType !== 'generic' && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Search to auto-fill
          </label>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              mediaType === 'book'
                ? 'Search by title or author...'
                : mediaType === 'music'
                ? 'Search by song or album...'
                : 'Search by title...'
            }
            className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
          />
          {isSearching && (
            <p className="mt-1 text-sm text-gray-500">Searching...</p>
          )}
          {searchResults.length > 0 && (
            <div className="mt-2 border rounded-md bg-white shadow-md divide-y">
              {searchResults.map((result, i) => (
                <div
                  key={i}
                  className="flex items-center p-3 hover:bg-library-cream/50 cursor-pointer"
                  onClick={() => fillFromResult(result)}
                >
                  {result.cover_image && (
                    <img
                      src={result.cover_image}
                      alt={result.title}
                      className="w-10 h-14 object-cover mr-3 rounded flex-shrink-0"
                    />
                  )}
                  <div>
                    <p className="font-medium text-library-brown">{result.title}</p>
                    {result.creator && (
                      <p className="text-sm text-library-wood">{result.creator}</p>
                    )}
                    {result.release_year && (
                      <p className="text-xs text-library-saddle">{result.release_year}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Common fields */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Title*
          </label>
          <input
            {...register('title', { required: 'Title is required' })}
            className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
          />
          {errors.title && (
            <p className="mt-1 text-sm text-red-600">{errors.title.message}</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {CREATOR_LABEL[mediaType]}
          </label>
          <input
            {...register('creator')}
            className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Year
          </label>
          <input
            type="number"
            {...register('release_year', {
              valueAsNumber: true,
              min: { value: 1000, message: 'Year must be after 1000' },
              max: {
                value: new Date().getFullYear() + 1,
                message: 'Year cannot be in the future',
              },
            })}
            className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
          />
          {errors.release_year && (
            <p className="mt-1 text-sm text-red-600">{errors.release_year.message}</p>
          )}
        </div>

        {/* External URL shown for generic and music */}
        {(mediaType === 'generic' || mediaType === 'music') && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Link (optional)
            </label>
            <input
              type="url"
              {...register('external_url')}
              placeholder="https://..."
              className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
            />
          </div>
        )}

        <div className="md:col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Description
          </label>
          <textarea
            {...register('description')}
            rows={4}
            className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-3">
            Cover Image
          </label>
          <div className="flex flex-col sm:flex-row items-start gap-6">
            <div className="w-32 flex-shrink-0">
              {watchedCoverImage && !imageError ? (
                <img
                  src={watchedCoverImage}
                  alt="Cover preview"
                  className="max-w-full h-auto rounded-md shadow-sm"
                  onError={() => setImageError(true)}
                />
              ) : (
                <div
                  className={`h-48 w-32 flex items-center justify-center rounded ${
                    watchedTitle ? 'bg-library-teal' : 'bg-library-saddle'
                  }`}
                >
                  <span className="text-white text-6xl font-bold">
                    {watchedTitle ? watchedTitle.charAt(0).toUpperCase() : '?'}
                  </span>
                </div>
              )}
            </div>
            <div className="flex-grow">
              <input type="hidden" {...register('cover_image')} />
              <ImageUploader
                onUpload={handleImageUpload}
                existingImageUrl={initialData.cover_image}
                label="Upload Image"
              />
              <p className="mt-2 text-sm text-gray-500">
                Or let the search auto-fill the cover image
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-3 pt-4">
        <Button type="button" variant="outline" onClick={() => window.history.back()}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={isLoading}>
          {isLoading ? 'Saving...' : initialData.id ? 'Update' : 'Add to Collection'}
        </Button>
      </div>
    </form>
  );
};

export default MediaForm;
