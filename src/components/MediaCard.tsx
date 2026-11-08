import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { MediaItem, MediaType } from '../types';
import { getPlaceholderColor } from '../utils/placeholderUtils';

interface MediaCardProps {
  item: MediaItem;
  showLink?: boolean;
}

const MEDIA_TYPE_LABELS: Record<MediaType, string> = {
  book: 'Book',
  film_tv: 'Film / TV',
  music: 'Music',
  podcast: 'Podcast',
  generic: 'Special',
};

const MEDIA_TYPE_BADGE_CLASSES: Record<MediaType, string> = {
  book: 'bg-library-teal/20 text-library-teal',
  film_tv: 'bg-library-gold/20 text-library-brown',
  music: 'bg-purple-100 text-purple-700',
  podcast: 'bg-orange-100 text-orange-700',
  generic: 'bg-library-cream text-library-saddle border border-library-gold/30',
};

const MediaCard: React.FC<MediaCardProps> = ({ item, showLink = true }) => {
  const [imageError, setImageError] = useState(false);
  const showPlaceholder = !item.cover_image || imageError;

  return (
    <motion.div
      className="vintage-card rounded-lg overflow-hidden transition-all"
      whileHover={{ y: -5 }}
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="flex flex-col md:flex-row">
        <div className="w-full md:w-1/3 flex justify-center p-4 bg-library-cream/50">
          {showPlaceholder ? (
            <div
              className={`h-48 w-32 flex items-center justify-center rounded shadow-md ${getPlaceholderColor(item.title)}`}
            >
              <span className="text-white text-6xl font-serif font-bold drop-shadow-lg">
                {item.title.charAt(0).toUpperCase()}
              </span>
            </div>
          ) : (
            <img
              src={item.cover_image}
              alt={`${item.title} cover`}
              className="h-48 object-contain rounded shadow-md"
              onError={() => setImageError(true)}
            />
          )}
        </div>
        <div className="w-full md:w-2/3 p-4">
          <div className="flex items-start justify-between gap-2 mb-2">
            <h3 className="font-serif text-xl text-library-brown">{item.title}</h3>
            <span
              className={`text-xs font-medium px-2 py-1 rounded-full flex-shrink-0 ${MEDIA_TYPE_BADGE_CLASSES[item.media_type]}`}
            >
              {MEDIA_TYPE_LABELS[item.media_type]}
            </span>
          </div>
          {item.creator && <p className="text-library-wood mb-2">By {item.creator}</p>}
          {item.release_year && (
            <p className="text-library-saddle text-sm mb-4">{item.release_year}</p>
          )}
          {item.description && (
            <p className="text-library-wood text-sm mb-4 line-clamp-3 border-l-2 border-library-gold/50 pl-3 italic">
              {item.description}
            </p>
          )}
          {item.external_url && (
            <a
              href={item.external_url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-library-teal text-sm hover:underline block mb-2"
            >
              Open link ↗
            </a>
          )}
          {showLink && (
            <Link
              to={`/media/${item.id}`}
              className="inline-block mt-2 px-4 py-2 bg-library-teal text-library-cream rounded hover:bg-library-saddle transition-all duration-300 vintage-btn"
            >
              View Details
            </Link>
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default MediaCard;
