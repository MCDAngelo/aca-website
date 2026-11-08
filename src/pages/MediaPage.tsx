import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getMediaItems } from '../services/supabaseService';
import MediaCard from '../components/MediaCard';
import Button from '../components/Button';
import { useAuth } from '../context/AuthContext';
import { MediaType } from '../types';

const TABS: { label: string; value: MediaType | 'all' }[] = [
  { label: 'All', value: 'all' },
  { label: 'Books', value: 'book' },
  { label: 'Films & TV', value: 'film_tv' },
  { label: 'Music', value: 'music' },
  { label: 'Podcasts', value: 'podcast' },
  { label: 'Special', value: 'generic' },
];

const MediaPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, familyMember, isLoading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<MediaType | 'all'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (!authLoading && (!user || !familyMember)) navigate('/login');
  }, [user, familyMember, authLoading, navigate]);

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['media_items'],
    queryFn: () => getMediaItems(),
    enabled: !!user && !!familyMember,
  });

  const filtered = items.filter((item) => {
    const matchesTab = activeTab === 'all' || item.media_type === activeTab;
    if (!matchesTab) return false;
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      item.title.toLowerCase().includes(term) ||
      (item.creator && item.creator.toLowerCase().includes(term)) ||
      (item.description && item.description.toLowerCase().includes(term))
    );
  });

  if (authLoading || !user || !familyMember) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-library-teal"></div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col md:flex-row justify-between items-center mb-4">
        <h1 className="text-2xl font-bold text-gray-900 mb-4 md:mb-0">Collection</h1>
        <div className="w-full md:w-auto flex flex-col md:flex-row gap-3">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search collection..."
            className="w-full md:w-64 px-4 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-library-teal"
          />
          <Button variant="primary" onClick={() => navigate('/media/new')}>
            Add New
          </Button>
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex flex-wrap gap-1 mb-6 border-b border-library-gold/30 pb-2">
        {TABS.map((tab) => (
          <button
            key={tab.value}
            onClick={() => setActiveTab(tab.value)}
            className={`px-4 py-2 text-sm font-medium rounded-t transition-colors ${
              activeTab === tab.value
                ? 'bg-library-teal text-library-cream'
                : 'text-library-wood hover:bg-library-cream'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-library-teal"></div>
        </div>
      ) : filtered.length > 0 ? (
        <div className="grid gap-6">
          {filtered.map((item) => (
            <MediaCard key={item.id} item={item} />
          ))}
        </div>
      ) : (
        <div className="text-center p-12 bg-white rounded-lg shadow">
          <p className="text-xl font-semibold text-gray-700 mb-2">
            {searchTerm ? 'No results match your search' : 'Nothing here yet'}
          </p>
          {!searchTerm && (
            <Button
              variant="primary"
              onClick={() => navigate('/media/new')}
              className="mt-4"
            >
              Add the first item
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

export default MediaPage;
