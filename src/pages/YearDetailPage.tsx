import React, { useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getRecommendationsByYear, getYears } from '../services/supabaseService';
import MediaCard from '../components/MediaCard';
import Button from '../components/Button';
import PickBadge from '../components/PickBadge';
import PickReleaseControl from '../components/PickReleaseControl';
import { useReleaseActions } from '../hooks/useReleaseActions';
import { isPickReleased } from '../utils/pickRelease';
import { groupRecommendationsByMember } from '../utils/recommendationGrouping';
import { useAuth } from '../context/AuthContext';
import { Year } from '../types';

const YearDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, familyMember, isAdmin, isLoading: authLoading } = useAuth();

  useEffect(() => {
    if (!authLoading && (!user || !familyMember)) navigate('/login');
  }, [user, familyMember, authLoading, navigate]);

  const isMember = !!user && !!familyMember;
  const { data: recommendations = [], isLoading } = useQuery({
    queryKey: ['recommendations', id],
    queryFn: () => id ? getRecommendationsByYear(id) : Promise.resolve([]),
    enabled: !!id && isMember,
  });

  const { data: years = [], isError: yearsFailed } = useQuery({
    queryKey: ['years'],
    queryFn: getYears,
    enabled: isMember,
  });
  const year = years.find((y) => y.id === id);
  const isUnreleased = !!year && !year.released_at;
  const { releaseMine, releaseYear, unreleaseYear } = useReleaseActions();

  const recommendationsByMember = groupRecommendationsByMember(recommendations);
  const hasHiddenPick = recommendations.some(
    (rec) => rec.family_member_id === familyMember?.id && !isPickReleased(rec)
  );

  const confirmReleaseYear = ({ id: yearId, academic_year }: Year) => {
    if (
      window.confirm(
        `Release everyone's picks for ${academic_year}? The whole family will see them straight away.`
      )
    ) {
      releaseYear.mutate(yearId);
    }
  };

  const confirmUnreleaseYear = ({ id: yearId, academic_year }: Year) => {
    if (
      window.confirm(
        `Undo the release for ${academic_year}? Picks will be hidden again, except ones people released themselves, which stay visible.`
      )
    ) {
      unreleaseYear.mutate(yearId);
    }
  };

  if (authLoading || !user || !familyMember) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-library-teal"></div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-y-3 mb-6">
        <button 
          onClick={() => navigate('/years')} 
          className="text-blue-600 hover:text-blue-800 mr-4"
        >
          &larr; Back to Years
        </button>
        <h1 className="text-2xl font-bold text-gray-900">
          {year?.academic_year || 'Year Details'}
        </h1>
        
        <div className="ml-auto flex flex-wrap gap-2">
          {year && !year.released_at && familyMember && hasHiddenPick && (
            <Button
              variant="outline"
              isLoading={releaseMine.isPending}
              onClick={() => releaseMine.mutate({ yearId: year.id, memberId: familyMember.id })}
            >
              Release all mine
            </Button>
          )}
          {year && user && isAdmin && (
            year.released_at ? (
              <Button
                variant="outline"
                isLoading={unreleaseYear.isPending}
                onClick={() => confirmUnreleaseYear(year)}
              >
                Undo release
              </Button>
            ) : (
              <Button
                variant="success"
                isLoading={releaseYear.isPending}
                onClick={() => confirmReleaseYear(year)}
              >
                Release all picks
              </Button>
            )
          )}
          {user && isAdmin && (
            <Button
              variant="primary"
              onClick={() => navigate('/collection')}
            >
              Add Recommendation
            </Button>
          )}
        </div>
      </div>

      {yearsFailed && (
        <p className="mb-6 text-library-burgundy">
          Couldn't load this year's details. Please refresh the page.
        </p>
      )}

      {isUnreleased && (
        <p className="mb-6 text-library-brown">
          Picks for this year are hidden until they're released. Only you can see your own hidden picks.
        </p>
      )}
      
      {isLoading ? (
        <div className="flex justify-center items-center h-64">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-700 mx-auto mb-4"></div>
            <p className="text-gray-600">Loading recommendations...</p>
          </div>
        </div>
      ) : recommendationsByMember.length > 0 ? (
        <div className="space-y-10">
          {recommendationsByMember.map(({ member, recommendations }) => (
            <div key={member.id} className="bg-white rounded-lg shadow-md p-6">
              <h2 className="text-xl font-bold text-gray-800 mb-4">{member.name}'s Recommendations</h2>
              <div className="space-y-6">
                {recommendations.map((rec) => (
                  <div key={rec.id} className="border-t pt-4">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <PickBadge isMainPick={rec.is_main_pick} />
                      <PickReleaseControl rec={rec} isOwner={rec.family_member_id === familyMember?.id} />
                    </div>
                    {rec.media_item && <MediaCard item={rec.media_item} />}
                    {rec.notes && (
                      <div className="mt-4 bg-gray-50 p-4 rounded-md">
                        <h3 className="font-semibold text-gray-700 mb-2">Notes:</h3>
                        <p className="text-gray-600 italic">{rec.notes}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center p-12 bg-white rounded-lg shadow">
          <p className="text-xl font-semibold text-gray-700 mb-2">
            {isUnreleased ? 'No picks to show yet' : 'No recommendations for this year'}
          </p>
          <p className="text-gray-600">
            {isUnreleased
              ? "Picks will appear here once they're released."
              : 'Recommendations will appear here once they are added.'}
          </p>
        </div>
      )}
    </div>
  );
};

export default YearDetailPage; 