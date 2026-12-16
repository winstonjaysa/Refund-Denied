import React, { useEffect, useState } from 'react';
import type { SpriteAtlas } from '../assets/spriteAtlasLoader';
import { ITEM_BY_ID } from '../data/itemCatalog';

interface AnimatedItemCardVisualProps {
  atlas: SpriteAtlas;
  itemId: string;
  sizeClass?: string;
  silhouetted?: boolean;
}

/**
 * Renders any catalog item with bespoke, artwork-native micro-animations:
 * - Alarm Clock: draws ONLY crisp ticking hands directly onto the sprite's own
 *   cleaned cream dial using exact pixel-detected coordinates (zero nested fake
 *   clock-inside-clock!).
 * - Zero primitive clip-art circles or misaligned SVG flames over comic ink.
 */
export const AnimatedItemCardVisual: React.FC<AnimatedItemCardVisualProps> = ({
  atlas,
  itemId,
  sizeClass = 'w-20 h-20',
  silhouetted = false,
}) => {
  const sprite = atlas.items[itemId] ?? atlas.items.box_small;
  const spec = ITEM_BY_ID[itemId];
  const [clockNowMs, setClockNowMs] = useState(() => Date.now());

  // Crisp mechanical sweep for the alarm clock (ticks at 20Hz for authentic quartz/escapement motion)
  useEffect(() => {
    if (itemId !== 'alarm_clock' || silhouetted) return;
    const id = window.setInterval(() => {
      setClockNowMs(Date.now());
    }, 50);
    return () => window.clearInterval(id);
  }, [itemId, silhouetted]);

  let animClass = 'anim-item-float';
  if (!silhouetted) {
    if (itemId === 'alarm_clock') animClass = 'anim-item-alarm';
    else if (itemId === 'crowned_frog') animClass = 'anim-item-hop';
    else if (itemId === 'chattering_teeth') animClass = 'anim-item-chatter';
    else if (itemId === 'live_raccoon') animClass = 'anim-item-scamper';
    else if (itemId === 'orange_cat_box') animClass = 'anim-item-purr';
    else if (itemId === 'cursed_vhs') animClass = 'anim-item-vhs';
    else if (itemId === 'rubber_chicken' || itemId === 'flamingo_float') animClass = 'anim-item-squeeze';
    else if (itemId === 'porcelain_doll' || itemId === 'purple_owl_toy') animClass = 'anim-item-creepy';
    else if (itemId === 'snapped_keyboard') animClass = 'anim-item-rgb';
    else if (itemId === 'brick_phone' || itemId === 'crashed_drone') animClass = 'anim-item-alarm';
  } else {
    animClass = '';
  }

  // Compute exact native sprite coordinates for the alarm clock hands
  const dial = atlas.alarmClockDial;
  const sw = Math.max(1, sprite.width);
  const sh = Math.max(1, sprite.height);
  const dialCx = dial.cx * sw;
  const dialCy = dial.cy * sh;
  const dialR = dial.r * Math.min(sw, sh);

  // Use real current time + gentle accelerated sweep so players immediately see the hands working
  const elapsedSec = (clockNowMs / 1000) % 43200;
  const secondAngle = (elapsedSec * 36) % 360; // Smooth brisk tick-sweep (10s/rev)
  const minuteAngle = (112 + elapsedSec * 3.0) % 360;
  const hourAngle = (305 + elapsedSec * 0.25) % 360;

  const isGlowing =
    !silhouetted && (itemId === 'glowing_pickles' || itemId === 'neon_spider_jar' || itemId === 'genie_lamp');
  const isValuable =
    !silhouetted &&
    (itemId === 'diamond_ring' ||
      itemId === 'chocolate_coins_chest' ||
      itemId === 'gold_trophy' ||
      itemId === 'purple_geode');

  // Preserve exact sprite aspect ratio inside the square slot so SVG overlays align 1:1 to pixels
  const aspectRatio = sw / sh;
  const fitStyle: React.CSSProperties =
    aspectRatio >= 1
      ? { width: '100%', height: `${(1 / aspectRatio) * 100}%` }
      : { height: '100%', width: `${aspectRatio * 100}%` };

  return (
    <div className={`relative ${sizeClass} shrink-0 flex items-center justify-center select-none`}>
      {/* Soft studio backlight halo strictly BEHIND the sprite */}
      {isGlowing && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-1 rounded-full bg-[#22C55E]/28 blur-md animate-pulse"
        />
      )}
      {isValuable && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-1.5 rounded-full bg-[#F5B700]/26 blur-md"
        />
      )}

      {/* Exact sprite-aspect stage so hands/overlays move in lockstep with the sprite's animation */}
      <div className={`relative z-10 ${animClass}`} style={fitStyle}>
        <img
          src={sprite.dataUrl}
          alt={silhouetted ? 'Undiscovered item' : spec?.name ?? itemId}
          className={`block w-full h-full object-contain drop-shadow-[0_3px_0_rgba(30,27,24,0.28)] ${
            silhouetted ? 'brightness-0 opacity-30' : ''
          }`}
          draggable={false}
        />

        {/* Native ticking clock hands drawn ONLY on the sprite's own cleaned dial */}
        {!silhouetted && itemId === 'alarm_clock' && (
          <svg
            viewBox={`0 0 ${sw} ${sh}`}
            className="pointer-events-none absolute inset-0 w-full h-full"
            aria-hidden="true"
          >
            {/* Subtle hour hand */}
            <line
              x1={dialCx}
              y1={dialCy}
              x2={dialCx}
              y2={dialCy - dialR * 0.44}
              stroke="#1E1B18"
              strokeWidth={Math.max(2.6, dialR * 0.12)}
              strokeLinecap="round"
              transform={`rotate(${hourAngle} ${dialCx} ${dialCy})`}
            />
            {/* Minute hand */}
            <line
              x1={dialCx}
              y1={dialCy}
              x2={dialCx}
              y2={dialCy - dialR * 0.65}
              stroke="#1E1B18"
              strokeWidth={Math.max(2.0, dialR * 0.085)}
              strokeLinecap="round"
              transform={`rotate(${minuteAngle} ${dialCx} ${dialCy})`}
            />
            {/* Crisp red sweeping second hand with counterweight tail */}
            <line
              x1={dialCx}
              y1={dialCy + dialR * 0.16}
              x2={dialCx}
              y2={dialCy - dialR * 0.69}
              stroke="#D62828"
              strokeWidth={Math.max(1.3, dialR * 0.055)}
              strokeLinecap="round"
              transform={`rotate(${secondAngle} ${dialCx} ${dialCy})`}
            />
            {/* Brass/red center arbor pin */}
            <circle
              cx={dialCx}
              cy={dialCy}
              r={Math.max(2.4, dialR * 0.095)}
              fill="#D62828"
              stroke="#1E1B18"
              strokeWidth={Math.max(1.1, dialR * 0.04)}
            />
          </svg>
        )}
      </div>
    </div>
  );
};
