import React from 'react';
import { CharacterAppearance, CharacterOutfit } from '../../simulation/types';

interface AvatarSwatchProps {
  name: string;
  appearance: CharacterAppearance;
  outfit: CharacterOutfit;
  size?: 'sm' | 'md' | 'lg';
  inactive?: boolean;
}

export const AvatarSwatch: React.FC<AvatarSwatchProps> = ({
  name,
  appearance,
  outfit,
  size = 'md',
  inactive = false,
}) => {
  const px = size === 'sm' ? 36 : size === 'lg' ? 68 : 44;

  return (
    <div
      aria-label={`${name} avatar`}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#dfd4c0] bg-[#faf4e8] ${
        inactive ? 'opacity-55 grayscale' : ''
      }`}
      style={{ width: px, height: px }}
    >
      <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
        {/* Shoulders / Outfit */}
        <path
          d="M12 64 C12 46, 52 46, 52 64 Z"
          fill={outfit.topColor}
        />
        {/* Collar */}
        <path d="M25 46 L32 53 L39 46 Z" fill="#faf6ee" />
        {outfit.accessory === 'tie' && (
          <path d="M30 50 L34 50 L35 62 L32 64 L29 62 Z" fill="#e69b6c" />
        )}

        {/* Hair back */}
        <circle cx="32" cy="27" r="16" fill={appearance.hairColor} />
        {appearance.hairStyle === 'bun' && (
          <circle cx="32" cy="11" r="6" fill={appearance.hairColor} />
        )}
        {appearance.hairStyle === 'ponytail' && (
          <ellipse cx="45" cy="29" rx="5" ry="9" fill={appearance.hairColor} />
        )}

        {/* Face */}
        <circle cx="32" cy="29" r="13.5" fill={appearance.skinColor} />

        {/* Hair top */}
        <path
          d="M18 27 C18 14, 46 14, 46 27 C42 21, 24 21, 18 27 Z"
          fill={appearance.hairColor}
        />
        {appearance.hairStyle === 'bob' && (
          <>
            <rect x="17" y="24" width="5" height="14" rx="2.5" fill={appearance.hairColor} />
            <rect x="42" y="24" width="5" height="14" rx="2.5" fill={appearance.hairColor} />
          </>
        )}

        {/* Eyes & cheeks */}
        <circle cx="27" cy="30" r="1.7" fill="#2d2724" />
        <circle cx="37" cy="30" r="1.7" fill="#2d2724" />
        <ellipse cx="23.5" cy="33.5" rx="2.3" ry="1.3" fill="#f2a29b" opacity="0.7" />
        <ellipse cx="40.5" cy="33.5" rx="2.3" ry="1.3" fill="#f2a29b" opacity="0.7" />

        {/* Glasses */}
        {outfit.accessory === 'glasses' && (
          <g stroke="#9c7a38" strokeWidth="1.4" fill="none">
            <circle cx="27" cy="30" r="3.8" />
            <circle cx="37" cy="30" r="3.8" />
            <line x1="30.8" y1="30" x2="33.2" y2="30" />
          </g>
        )}

        {/* Beret */}
        {outfit.accessory === 'beret' && (
          <ellipse cx="34" cy="14" rx="13" ry="4.5" transform="rotate(-8 34 14)" fill="#c87653" />
        )}
      </svg>
    </div>
  );
};
