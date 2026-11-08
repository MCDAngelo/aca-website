import React, { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getMediaItemById, updateMediaItem } from '../services/supabaseService';
import { MediaItem } from '../types';
import MediaForm from '../components/MediaForm';
import { useAuth } from '../context/AuthContext';
import { handleError, showSuccess } from '../utils/errorHandler';

const EditMediaPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, familyMember, isLoading: authLoading } = useAuth();

  useEffect(() => {
    if (!authLoading && (!user || !familyMember)) navigate('/login');
  }, [user, familyMember, authLoading, navigate]);

  const { data: item, isLoading: itemLoading } = useQuery({
    queryKey: ['media_item', id],
    queryFn: () => (id ? getMediaItemById(id) : Promise.resolve(null)),
    enabled: !!id,
  });

  const { mutate, isPending } = useMutation({
    mutationFn: (data: Partial<MediaItem>) => updateMediaItem(id!, data),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['media_items'] });
      queryClient.invalidateQueries({ queryKey: ['media_item', id] });
      showSuccess('Updated successfully!');
      navigate(`/media/${data.id}`);
    },
    onError: (error) => handleError(error, 'Failed to update. Please try again.'),
  });

  if (authLoading || itemLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-library-teal mx-auto"></div>
      </div>
    );
  }

  if (!user || !familyMember) return null;

  if (!item) {
    return (
      <div className="text-center p-12 bg-white rounded-lg shadow">
        <p className="text-xl font-semibold text-gray-700 mb-4">Item not found</p>
        <button
          onClick={() => navigate('/collection')}
          className="px-4 py-2 bg-library-teal text-library-cream rounded"
        >
          Back to Collection
        </button>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Edit: {item.title}</h1>
      <div className="bg-white rounded-lg shadow-md p-6">
        <MediaForm
          initialData={item}
          onSubmit={(data) => mutate(data)}
          isLoading={isPending}
        />
      </div>
    </div>
  );
};

export default EditMediaPage;
