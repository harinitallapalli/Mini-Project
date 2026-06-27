import { useEffect, useRef, useState } from 'react';
import { getStreamUrl } from '@/lib/api';

export function StreamViewer() {
  const imgRef = useRef<HTMLImageElement>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const img = new Image();
    const streamUrl = getStreamUrl();

    img.onload = () => {
      if (imgRef.current) {
        imgRef.current.src = streamUrl;
        setIsLoading(false);
        setError(null);
      }
    };

    img.onerror = () => {
      setError('Failed to load stream');
      setIsLoading(false);
      // Retry after 2 seconds
      setTimeout(() => {
        img.src = streamUrl + '?' + Date.now();
      }, 2000);
    };

    img.src = streamUrl;

    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, []);

  return (
    <div className="stream-viewer">
      {isLoading && <div className="stream-loading">Loading stream...</div>}
      {error && <div className="stream-error">{error}</div>}
      <img
        ref={imgRef}
        alt="Live Stream"
        className="stream-image"
        style={{
          display: isLoading ? 'none' : 'block',
        }}
      />
    </div>
  );
}
