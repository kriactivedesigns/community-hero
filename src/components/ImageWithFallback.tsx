import { useState, useEffect } from 'react';
import { ImageOff, Loader2 } from 'lucide-react';
import { cn } from '../lib/utils';

interface ImageWithFallbackProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackText?: string;
  aspectRatioClassName?: string;
}

export default function ImageWithFallback({
  src,
  alt,
  className,
  fallbackText = 'No Image Available',
  aspectRatioClassName = 'w-full h-full'
}: ImageWithFallbackProps) {
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);

  // Reset state if src changes
  useEffect(() => {
    setError(false);
    setLoading(true);
  }, [src]);

  if (!src || error) {
    return (
      <div className={cn("flex flex-col items-center justify-center bg-slate-50 border border-slate-100 text-slate-400 p-2 text-center", aspectRatioClassName, className)}>
        <ImageOff className="w-5 h-5 mb-1 opacity-60" />
        {fallbackText && <span className="text-[10px] font-medium leading-tight opacity-75">{fallbackText}</span>}
      </div>
    );
  }

  return (
    <div className={cn("relative overflow-hidden", aspectRatioClassName, className)}>
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-50 text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin opacity-50" />
        </div>
      )}
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onLoad={() => setLoading(false)}
        onError={() => {
          setError(true);
          setLoading(false);
        }}
        className={cn(
          "transition-opacity duration-300",
          loading ? "opacity-0" : "opacity-100",
          aspectRatioClassName,
          className
        )}
      />
    </div>
  );
}
