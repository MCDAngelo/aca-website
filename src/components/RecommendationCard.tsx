import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import PickBadge from './PickBadge';
import PickReleaseControl from './PickReleaseControl';
import { MEDIA_TYPE_BADGE_CLASSES } from './MediaCard';
import { getMediaBadgeLabel } from '../utils/mediaLabels';
import { getPlaceholderColor } from '../utils/placeholderUtils';
import { Recommendation } from '../types';

interface RecommendationCardProps {
  rec: Recommendation;
  isOwner: boolean;
}

// Two lines of notes, with a button for the rest when they don't fit.
const Notes: React.FC<{ text: string }> = ({ text }) => {
  const [expanded, setExpanded] = useState(false);
  const [isCut, setIsCut] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);

  // Whether the notes fit depends on the card's width. Once expanded there is
  // nothing to measure, and the button must stay to close them again.
  useEffect(() => {
    if (expanded) return;
    const measure = () => {
      const el = ref.current;
      if (el) setIsCut(el.scrollHeight > el.clientHeight);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [expanded, text]);

  return (
    <>
      <p
        ref={ref}
        className={`text-sm text-library-brown mt-1 whitespace-pre-line ${expanded ? '' : 'line-clamp-2'}`}
      >
        {text}
      </p>
      {isCut && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="min-h-[44px] md:min-h-0 text-sm text-library-teal hover:underline"
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </>
  );
};

// One pick, compact enough to list many under a year heading. The title's link
// is stretched over the whole card, and the buttons sit above it.
const RecommendationCard: React.FC<RecommendationCardProps> = ({ rec, isOwner }) => {
  const [imageError, setImageError] = useState(false);
  const item = rec.media_item;

  return (
    <article className="vintage-card relative rounded-lg p-3 flex gap-3 [&_button]:relative [&_button]:z-10">
      <div className="w-14 h-20 flex-shrink-0">
        {item?.cover_image && !imageError ? (
          <img
            src={item.cover_image}
            alt={`${item.title} cover`}
            className="w-full h-full object-contain object-top rounded"
            onError={() => setImageError(true)}
          />
        ) : (
          <div
            className={`w-full h-full flex items-center justify-center rounded shadow-md ${getPlaceholderColor(item?.title ?? '')}`}
          >
            <span className="text-white text-2xl font-serif font-bold drop-shadow-lg">
              {item?.title.charAt(0).toUpperCase()}
            </span>
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 break-words">
        <h3 className="font-serif text-base leading-snug text-library-brown">
          {item ? (
            <Link
              to={`/media/${rec.media_item_id}`}
              className="hover:underline focus:outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-library-teal"
            >
              {item.title}
            </Link>
          ) : (
            'Title unavailable'
          )}
        </h3>
        <div className="flex flex-wrap gap-x-3 text-sm text-library-saddle">
          {item?.creator && <span className="min-w-0">{item.creator}</span>}
          <span className="min-w-0">Recommended by {rec.family_member?.name}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-1 text-sm">
          {item && (
            <span
              className={`text-xs font-medium px-2 py-1 rounded-full ${MEDIA_TYPE_BADGE_CLASSES[item.media_type]}`}
            >
              {getMediaBadgeLabel(item)}
            </span>
          )}
          <PickBadge isMainPick={rec.is_main_pick} />
          <PickReleaseControl rec={rec} isOwner={isOwner} />
        </div>
        {rec.notes && <Notes text={rec.notes} />}
      </div>
    </article>
  );
};

export default RecommendationCard;
