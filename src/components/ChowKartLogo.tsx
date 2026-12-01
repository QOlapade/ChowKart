import React from 'react';
import logoUrl from '../assets/chowkart-logo.webp';

interface ChowKartLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'header' | 'compact' | 'hero';
  className?: string;
}

/** Width ÷ height of the ChowKart wordmark image. */
const LOGO_ASPECT = 780 / 160;

export const ChowKartLogo: React.FC<ChowKartLogoProps> = ({
  compact = false,
  size,
  variant,
  className = '',
}) => {
  const resolvedSize =
    size ?? (compact || variant === 'compact' ? 'sm' : variant === 'hero' ? 'lg' : 'md');

  const heightPx = resolvedSize === 'lg' ? 52 : resolvedSize === 'sm' ? 30 : 38;
  // Smaller on phones so the header logo and buttons fit side by side.
  const heightClass =
    resolvedSize === 'lg' ? 'h-[40px] sm:h-[52px]' : resolvedSize === 'sm' ? 'h-[26px] sm:h-[30px]' : 'h-[28px] sm:h-[38px]';

  return (
    <span className={`inline-flex items-center whitespace-nowrap shrink-0 select-none ${className}`}>
      <img
        src={logoUrl}
        alt="ChowKart"
        height={heightPx}
        width={Math.round(heightPx * LOGO_ASPECT)}
        className={`block w-auto ${heightClass}`}
        draggable={false}
        decoding="async"
      />
    </span>
  );
};
