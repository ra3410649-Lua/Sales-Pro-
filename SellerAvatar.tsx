import React, { useState } from 'react';

interface SellerAvatarProps {
  name: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}

const PALETTES = [
  'bg-navy-900 text-white',
  'bg-blue-700 text-white',
  'bg-slate-800 text-white',
  'bg-emerald-800 text-white',
];

function getInitials(name: string): string {
  const parts = name.replace('(Demo)', '').trim().split(/\s+/);
  if (parts.length === 0) return 'SP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getPalette(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return PALETTES[Math.abs(hash) % PALETTES.length];
}

export const SellerAvatar: React.FC<SellerAvatarProps> = ({ name, avatarUrl, size = 'md' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  const dims =
    size === 'sm' ? 'w-8 h-8 text-xs' : size === 'lg' ? 'w-14 h-14 text-base' : 'w-10 h-10 text-xs';

  if (avatarUrl && !imgFailed && /^https?:\/\/|^\/|^data:image\//.test(avatarUrl)) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${dims} rounded-full object-cover border border-slate-200 shrink-0`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${dims} ${getPalette(name)} rounded-full flex items-center justify-center font-semibold tracking-tight shrink-0 select-none border border-slate-200/40`}
    >
      {getInitials(name)}
    </div>
  );
};
