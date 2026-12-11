import { useState } from 'react';

interface ChannelAvatarProps {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  accentColor?: string;
}

const SIZE_CLASSES = {
  sm: 'w-7 h-7 text-xs',
  md: 'w-9 h-9 text-sm',
  lg: 'w-11 h-11 text-base',
  xl: 'w-20 h-20 text-2xl',
};

const PALETTE = [
  'bg-rose-600 text-white',
  'bg-amber-600 text-white',
  'bg-sky-600 text-white',
  'bg-emerald-600 text-white',
  'bg-indigo-600 text-white',
  'bg-neutral-700 text-white',
];

function pickColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) % PALETTE.length;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

export function ChannelAvatar({ name, src, size = 'md', accentColor }: ChannelAvatarProps) {
  const [imgError, setImgError] = useState(false);
  const initial = (name.trim().charAt(0) || 'H').toUpperCase();
  const sizeClass = SIZE_CLASSES[size];

  if (src && !imgError) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClass} rounded-full object-cover shrink-0 bg-neutral-200 dark:bg-neutral-800`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      style={accentColor ? { backgroundColor: accentColor } : undefined}
      className={`${sizeClass} rounded-full shrink-0 flex items-center justify-center font-display font-bold select-none ${
        accentColor ? 'text-white' : pickColor(name)
      }`}
    >
      {initial}
    </div>
  );
}
