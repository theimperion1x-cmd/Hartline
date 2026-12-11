import { Film } from 'lucide-react';
import { useState } from 'react';

interface MediaImageProps {
  src: string;
  alt: string;
  className?: string;
}

export function MediaImage({ src, alt, className = '' }: MediaImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-neutral-200 via-neutral-100 to-neutral-200 dark:from-[#1A1D24] dark:via-[#12141A] dark:to-[#1C1F28] text-neutral-500 dark:text-neutral-400 p-4 text-center ${className}`}
      >
        <Film className="w-7 h-7 mb-2 opacity-60" />
        <span className="text-xs font-medium line-clamp-2 max-w-[200px]">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
      loading="lazy"
    />
  );
}
