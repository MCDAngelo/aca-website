import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createMediaItem } from '../services/supabaseService';
import { MediaItem } from '../types';
import MediaForm from '../components/MediaForm';
import { useAuth } from '../context/AuthContext';
import { handleError, showSuccess } from '../utils/errorHandler';

const AddMediaPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, familyMember, isLoading: authLoading } = useAuth();

  useEffect(() => {
    if (!authLoading && (!user || !familyMember)) navigate('/login');
  }, [user, familyMember, authLoading, navigate]);

  const { mutate, isPending } = useMutation({
    mutationFn: (data: Partial<MediaItem>) => createMediaItem(data),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['media_items'] });
      showSuccess('Added to collection!');
      navigate(`/media/${data.id}?recommend=1`);
    },
    onError: (error) => handleError(error, 'Failed to add. Please try again.'),
  });

  if (authLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-library-teal mx-auto"></div>
      </div>
    );
  }

  if (!user || !familyMember) return null;

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Add to Collection</h1>
      <div className="bg-white rounded-lg shadow-md p-6">
        <MediaForm onSubmit={(data) => mutate(data)} isLoading={isPending} />
      </div>
    </div>
  );
};

export default AddMediaPage;
