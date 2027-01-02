import React, { useState } from 'react';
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

// One pick, compact enough to list many under a year heading.
const RecommendationCard: React.FC<RecommendationCardProps> = ({ rec, isOwner }) => {
  const [imageError, setImageError] = useState(false);
  const item = rec.media_item;

  return (
    <article className="vintage-card rounded-lg p-4 flex gap-4">
      <div className="w-[76px] h-[112px] flex-shrink-0">
        {item?.cover_image && !imageError ? (
          <img
            src={item.cover_image}
            alt={`${item.title} cover`}
            className="w-full h-full object-contain rounded shadow-md"
            onError={() => setImageError(true)}
          />
        ) : (
          <div
            className={`w-full h-full flex items-center justify-center rounded shadow-md ${getPlaceholderColor(item?.title ?? '')}`}
          >
            <span className="text-white text-3xl font-serif font-bold drop-shadow-lg">
              {item?.title.charAt(0).toUpperCase()}
            </span>
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 break-words">
        {item && (
          <span
            className={`inline-block text-xs font-medium px-2 py-1 rounded-full mb-1 ${MEDIA_TYPE_BADGE_CLASSES[item.media_type]}`}
          >
            {getMediaBadgeLabel(item)}
          </span>
        )}
        <h3 className="font-serif text-lg text-library-brown">
          {item ? (
            <Link to={`/media/${rec.media_item_id}`} className="hover:underline">
              {item.title}
            </Link>
          ) : (
            'Title unavailable'
          )}
        </h3>
        {item?.creator && <p className="text-sm text-library-saddle">{item.creator}</p>}
        <p className="text-sm text-library-saddle mt-1">
          Recommended by {rec.family_member?.name}
        </p>
        <div className="flex flex-wrap items-center gap-2 mt-2 text-sm">
          <PickBadge isMainPick={rec.is_main_pick} />
          <PickReleaseControl rec={rec} isOwner={isOwner} />
        </div>
        {rec.notes && (
          <p className="text-sm text-library-brown mt-2 whitespace-pre-line">{rec.notes}</p>
        )}
      </div>
    </article>
  );
};

export default RecommendationCard;
