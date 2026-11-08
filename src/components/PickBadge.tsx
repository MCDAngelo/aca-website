import React from 'react';

const PickBadge: React.FC<{ isMainPick: boolean }> = ({ isMainPick }) =>
  isMainPick ? (
    <span className="px-2 py-1 text-xs rounded-full bg-library-gold text-library-brown font-semibold">
      ★ Main pick
    </span>
  ) : (
    <span className="px-2 py-1 text-xs rounded-full bg-gray-100 text-gray-700">
      Honourable mention
    </span>
  );

export default PickBadge;
