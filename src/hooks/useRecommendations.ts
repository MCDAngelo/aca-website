import { useQuery } from '@tanstack/react-query';
import { getRecommendations } from '../services/supabaseService';

export const useRecommendations = ({ enabled = true } = {}) => {
  const { data, isLoading, error, refetch } = useQuery({
    // Kept apart from the admin page's ['recommendations']
    queryKey: ['recommendations', 'all'],
    queryFn: getRecommendations,
    enabled,
  });

  return {
    recommendations: data || [],
    isLoading,
    error,
    refetch,
  };
};

export default useRecommendations;
