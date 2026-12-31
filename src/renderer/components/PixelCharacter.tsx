import { useEffect, useState } from 'react';

/** One shared canvas for idle and walking; browser plays each timed WebP. */
export default function PixelCharacter({ direction }: { direction: -1 | 0 | 1 }) {
  const file = direction === 0 ? 'blink.webp' : direction < 0 ? 'walk-left.webp' : 'walk-right.webp';
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.all(['blink.webp', 'walk-left.webp', 'walk-right.webp'].map((name) => {
      const img = new Image();
      img.src = `pixel/${name}`;
      return img.decode();
    })).then(() => { if (live) setLoaded(true); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return <img src={`pixel/${loaded ? file : 'blink.webp'}`} alt="像素小新" draggable={false}
    width={144} height={192} style={{ display: 'block', imageRendering: 'pixelated', pointerEvents: 'none' }} />;
}
