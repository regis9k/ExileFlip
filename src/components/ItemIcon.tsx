import React, { useEffect, useState } from 'react';
import type { Item } from '../types/market';

interface ItemIconProps {
  item: Pick<Item, 'image' | 'name'>;
  className?: string;
}

/**
 * Compact 16x16 item icon with graceful zero-shift fallback:
 * hides itself cleanly if no image URL is present or if CDN loading fails.
 */
export const ItemIcon: React.FC<ItemIconProps> = ({ item, className = '' }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [item.image]);

  if (!item.image || failed) return null;

  return (
    <img
      src={item.image}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`w-4 h-4 object-contain shrink-0 select-none ${className}`}
    />
  );
};
