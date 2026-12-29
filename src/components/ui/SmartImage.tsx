import { useState } from 'react';
import { TrainFront } from 'lucide-react';

interface SmartImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function SmartImage({
  src,
  alt,
  className = '',
  fallbackTitle,
}: SmartImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#17365D] border-b-4 border-[#E5B52B] text-white ${className}`}
        role="img"
        aria-label={alt}
      >
        <TrainFront className="h-9 w-9 text-[#E5B52B] mb-2" strokeWidth={1.5} />
        {fallbackTitle && (
          <span className="font-board text-base font-bold uppercase tracking-[0.06em] text-[#EAE4D6] px-4 text-center">
            {fallbackTitle}
          </span>
        )}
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
    />
  );
}
