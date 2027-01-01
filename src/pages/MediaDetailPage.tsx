import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteMediaItem, getMediaItemById } from '../services/supabaseService';
import Button from '../components/Button';
import RecommendationPanel from '../components/RecommendationPanel';
import { useAuth } from '../context/AuthContext';
import { getPlaceholderColor } from '../utils/placeholderUtils';
import { handleError, showSuccess } from '../utils/errorHandler';
import {
  isBookMetadata,
  isFilmMetadata,
  isMusicMetadata,
  isPodcastMetadata,
  isOtherMetadata,
} from '../types';

const MediaDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, familyMember, isAdmin, isLoading: authLoading } = useAuth();
  const [imageError, setImageError] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!authLoading && (!user || !familyMember)) navigate('/login');
  }, [user, familyMember, authLoading, navigate]);

  const { data: item, isLoading, error } = useQuery({
    queryKey: ['media_item', id],
    queryFn: () => (id ? getMediaItemById(id) : Promise.resolve(null)),
    enabled: !!id && !!user && !!familyMember,
  });

  const deleteMutation = useMutation({
    mutationFn: deleteMediaItem,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['media_items'] });
      queryClient.invalidateQueries({ queryKey: ['recommendations'] });
      showSuccess('Item deleted.');
      navigate('/collection');
      queryClient.removeQueries({ queryKey: ['media_item', id] });
    },
    onError: (err) => handleError(err, 'Failed to delete item. Please try again.'),
  });

  const handleDelete = () => {
    if (!item) return;
    const ok = window.confirm(
      `Delete "${item.title}"? This also deletes every recommendation of it, including any that are still hidden, and cannot be undone.`
    );
    if (ok) deleteMutation.mutate(item.id);
  };

  if (authLoading || !user || !familyMember || isLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-library-teal mx-auto"></div>
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="text-center p-12 bg-white rounded-lg shadow">
        <p className="text-xl font-semibold text-gray-700 mb-4">Item not found</p>
        <Button onClick={() => navigate('/collection')}>Back to Collection</Button>
      </div>
    );
  }

  const meta = item.metadata;

  return (
    <div>
      <div className="flex items-center mb-6">
        <button
          onClick={() => navigate('/collection')}
          className="text-library-teal hover:text-library-brown mr-4"
        >
          &larr; Back to Collection
        </button>
        {user && familyMember && (
          <Button
            variant="secondary"
            onClick={() => navigate(`/media/${item.id}/edit`)}
            className="ml-auto"
          >
            Edit
          </Button>
        )}
        {isAdmin && (
          <Button
            variant="danger"
            onClick={handleDelete}
            disabled={deleteMutation.isPending}
            className="ml-2"
          >
            Delete
          </Button>
        )}
      </div>

      <div className="bg-white rounded-lg shadow-md overflow-hidden">
        <div className="p-6 md:p-8">
          <div className="flex flex-col md:flex-row">
            <div className="w-full md:w-1/3 flex justify-center mb-6 md:mb-0">
              {!item.cover_image || imageError ? (
                <div
                  className={`h-64 md:h-80 w-48 md:w-56 flex items-center justify-center rounded ${getPlaceholderColor(item.title)}`}
                >
                  <span className="text-white text-8xl font-bold">
                    {item.title.charAt(0).toUpperCase()}
                  </span>
                </div>
              ) : (
                <img
                  src={item.cover_image}
                  alt={`${item.title} cover`}
                  className="h-64 md:h-80 object-contain rounded"
                  onError={() => setImageError(true)}
                />
              )}
            </div>

            <div className="w-full md:w-2/3 md:pl-8">
              <h1 className="text-3xl font-bold text-gray-900 mb-2">{item.title}</h1>
              {item.creator && (
                <p className="text-xl text-gray-700 mb-1">{item.creator}</p>
              )}
              {item.release_year && (
                <p className="text-gray-500 mb-4">{item.release_year}</p>
              )}

              <div className="space-y-2 mb-6">
                {/* Book metadata */}
                {isBookMetadata(meta) && meta.page_count && (
                  <p className="text-sm text-gray-600">
                    <span className="font-semibold">Pages:</span> {meta.page_count}
                  </p>
                )}
                {isBookMetadata(meta) && meta.isbn && (
                  <p className="text-sm text-gray-600">
                    <span className="font-semibold">ISBN:</span> {meta.isbn}
                  </p>
                )}
                {isBookMetadata(meta) &&
                  meta.categories &&
                  meta.categories.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {meta.categories.map((c, i) => (
                        <span
                          key={i}
                          className="px-2 py-1 bg-gray-100 text-gray-800 text-xs rounded-full"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  )}

                {/* Other metadata */}
                {isOtherMetadata(meta) && meta.kind && (
                  <p className="text-sm text-gray-600">
                    <span className="font-semibold">Kind:</span> {meta.kind}
                  </p>
                )}

                {/* Film metadata */}
                {isFilmMetadata(meta) && meta.tmdb_type && (
                  <p className="text-sm text-gray-600">
                    <span className="font-semibold">Type:</span>{' '}
                    {meta.tmdb_type === 'movie' ? 'Movie' : 'TV Show'}
                  </p>
                )}
                {isFilmMetadata(meta) && meta.runtime && (
                  <p className="text-sm text-gray-600">
                    <span className="font-semibold">Runtime:</span> {meta.runtime} min
                  </p>
                )}

                {/* Music metadata */}
                {isMusicMetadata(meta) && meta.music_kind && (
                  <p className="text-sm text-gray-600">
                    <span className="font-semibold">Type:</span>{' '}
                    {meta.music_kind === 'song' ? 'Song' : 'Album'}
                  </p>
                )}
                {isMusicMetadata(meta) && meta.album && (
                  <p className="text-sm text-gray-600">
                    <span className="font-semibold">Album:</span> {meta.album}
                  </p>
                )}

                {/* Podcast metadata */}
                {isPodcastMetadata(meta) && meta.feed_url && (
                  <a
                    href={meta.feed_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-library-teal hover:underline block"
                  >
                    RSS Feed ↗
                  </a>
                )}
              </div>

              {item.description && (
                <div className="mb-6">
                  <h3 className="text-sm font-semibold text-gray-500 mb-2">
                    Description
                  </h3>
                  <p className="text-gray-700 whitespace-pre-line">{item.description}</p>
                </div>
              )}

              <RecommendationPanel
                key={item.id}
                mediaItemId={item.id}
                startOpen={searchParams.get('recommend') === '1'}
              />

              {item.external_url && (
                <a
                  href={item.external_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center text-library-teal hover:text-library-brown"
                >
                  Open link ↗
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MediaDetailPage;
