import React, { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getYears } from '../services/supabaseService';
import Button from '../components/Button';
import RecommendationCard from '../components/RecommendationCard';
import { FilterPanel, FilterPills } from '../components/RecommendationFilters';
import YearReleaseControls from '../components/YearReleaseControls';
import useRecommendations from '../hooks/useRecommendations';
import { isPickReleased } from '../utils/pickRelease';
import {
  Filters,
  FilterGroup,
  NO_FILTERS,
  filterRecommendations,
  getDefaultYear,
  getEarlyReleases,
  getFilterOptions,
  groupByYear,
  listable,
  readFilters,
  toggleFilter,
  writeFilters,
} from '../utils/recommendationFilters';
import { useAuth } from '../context/AuthContext';

const Spinner: React.FC = () => (
  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-library-teal mx-auto"></div>
);

const Message: React.FC<{ title: string; children?: React.ReactNode }> = ({ title, children }) => (
  <div className="text-center p-12 bg-white rounded-lg shadow">
    <p className="text-xl font-semibold text-library-brown mb-2">{title}</p>
    {children}
  </div>
);

// Every visible pick, filtered by year, type and person
const YearsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, familyMember, isAdmin, isLoading: authLoading } = useAuth();
  const countRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!authLoading && (!user || !familyMember)) navigate('/login');
  }, [user, familyMember, authLoading, navigate]);

  const isMember = !authLoading && !!user && !!familyMember;
  const {
    recommendations,
    isLoading: picksLoading,
    error: picksError,
  } = useRecommendations({ enabled: isMember });
  const {
    data: years = [],
    isLoading: yearsLoading,
    isError: yearsFailed,
  } = useQuery({
    queryKey: ['years'],
    queryFn: getYears,
    enabled: isMember,
  });

  if (authLoading || !user || !familyMember) {
    return (
      <div className="flex justify-center items-center h-64">
        <Spinner />
      </div>
    );
  }

  const picks = listable(recommendations);
  // The address is the only copy of the filters
  const filters = readFilters(searchParams, years, picks);
  const shown = filterRecommendations(picks, filters);
  const options = getFilterOptions(picks, years, filters);
  const picksFailed = !!picksError && picks.length === 0;

  const singleYear =
    filters.years.length === 1
      ? years.find((y) => y.academic_year === filters.years[0])
      : undefined;
  const onlyYearTicked = !!singleYear && filters.types.length === 0 && filters.people.length === 0;
  const hasHiddenPick = picks.some(
    (rec) =>
      rec.year_id === singleYear?.id &&
      rec.family_member_id === familyMember.id &&
      !isPickReleased(rec)
  );
  const earlyReleases =
    singleYear && singleYear.academic_year === getDefaultYear(years, picks)
      ? getEarlyReleases(years, picks, singleYear.academic_year)
      : null;

  const setFilters = (next: Filters) => setSearchParams(writeFilters(next));
  const toggle = (group: FilterGroup, value: string) =>
    setFilters(toggleFilter(filters, group, value));
  const clearFilters = () => setFilters(NO_FILTERS);
  // For buttons that disappear when used, so keyboard users keep their place
  const focusCount = () => countRef.current?.focus();

  const emptyMessage = () => {
    if (picksFailed) {
      return <Message title="Couldn't load recommendations. Please refresh the page." />;
    }
    if (picks.length === 0 && !singleYear) return <Message title="No recommendations yet" />;
    if (onlyYearTicked) {
      const released = !!singleYear?.released_at;
      return (
        <Message title={released ? 'No recommendations for this year' : 'No picks to show yet'}>
          <p className="text-library-saddle">
            {released
              ? 'Recommendations will appear here once they are added.'
              : "Picks will appear here once they're released."}
          </p>
        </Message>
      );
    }
    return (
      <Message title="No picks match these filters">
        <Button
          variant="outline"
          className="min-h-[44px]"
          onClick={() => {
            focusCount();
            clearFilters();
          }}
        >
          Clear filters
        </Button>
      </Message>
    );
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-serif font-bold text-library-brown">Recommendations</h1>
        {isAdmin && (
          <Button variant="primary" className="min-h-[44px]" onClick={() => navigate('/collection')}>
            Add Recommendation
          </Button>
        )}
      </div>

      {picksLoading || yearsLoading ? (
        <div className="text-center py-16">
          <Spinner />
          <p className="mt-4 text-library-saddle">Loading recommendations...</p>
        </div>
      ) : (
        <div className="md:flex md:items-start md:gap-8">
          {!picksFailed && (
            <div className="mb-4 md:mb-0 md:w-56 md:flex-shrink-0">
              <FilterPanel options={options} resultCount={shown.length} onToggle={toggle} />
            </div>
          )}

          <div className="min-w-0 flex-1">
            {yearsFailed && !picksFailed && (
              <p className="mb-6 text-library-burgundy">
                Couldn't load the years. Please refresh the page.
              </p>
            )}

            {singleYear && (
              <YearReleaseControls
                key={singleYear.id}
                year={singleYear}
                memberId={familyMember.id}
                hasHiddenPick={hasHiddenPick}
                isAdmin={isAdmin}
                // Keeps this year ticked when the release changes the default
                onYearChange={() => setSearchParams(writeFilters(filters), { replace: true })}
              />
            )}

            {earlyReleases && (
              <div className="flex flex-wrap items-center gap-3 mb-6 text-library-brown">
                <p>
                  {earlyReleases.count === 1
                    ? `1 pick from ${earlyReleases.year} has been shared early.`
                    : `${earlyReleases.count} picks from ${earlyReleases.year} have been shared early.`}
                </p>
                <Button
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={() => {
                    focusCount();
                    setFilters({ ...NO_FILTERS, years: [earlyReleases.year] });
                  }}
                >
                  See {earlyReleases.year}
                </Button>
              </div>
            )}

            {!picksFailed && (
              <div className="mb-6">
                <FilterPills
                  options={options}
                  resultCount={shown.length}
                  onToggle={toggle}
                  onClear={clearFilters}
                  countRef={countRef}
                />
              </div>
            )}

            {shown.length === 0 ? (
              emptyMessage()
            ) : (
              <div className="space-y-8">
                {groupByYear(shown).map((group) => (
                  <section key={group.year}>
                    <h2 className="text-xl font-serif font-bold text-library-brown mb-3">
                      {group.year}
                    </h2>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {group.recommendations.map((rec) => (
                        <RecommendationCard
                          key={rec.id}
                          rec={rec}
                          isOwner={rec.family_member_id === familyMember.id}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default YearsPage;
