
import React from 'react';

interface ChowKartLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'header' | 'compact' | 'hero';
  className?: string;
}

export const ChowKartLogo: React.FC<ChowKartLogoProps> = ({
  compact = false,
  size,
  variant,
  className = '',
}) => {
  const resolvedSize =
    size ?? (compact || variant === 'compact' ? 'sm' : variant === 'hero' ? 'lg' : 'md');

  const heightPx = resolvedSize === 'lg' ? 52 : resolvedSize === 'sm' ? 30 : 38;

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap shrink-0 select-none ${className}`}
      aria-label="ChowKart"
    >
      <svg
        height={heightPx}
        viewBox="0 0 472 114"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-auto block drop-shadow-[0_1px_1px_rgba(0,0,0,0.06)]"
        role="img"
        aria-label="ChowKart logo"
      >
        {/* Letter C */}
        <path
          d="M57.5 34.5C51.6 26.8 42.2 22.5 31.8 22.5C14.8 22.5 2 35.8 2 54.5C2 73.2 14.8 86.5 31.8 86.5C42.5 86.5 51.8 82.0 57.6 74.2L47.2 66.2C43.5 71.2 38.2 74.0 32.0 74.0C22.0 74.0 15.2 65.8 15.2 54.5C15.2 43.2 22.0 35.0 32.0 35.0C38.1 35.0 43.4 37.8 47.0 42.6L57.5 34.5Z"
          fill="#086A36"
        />

        {/* Letter h */}
        <path
          d="M64 17C72.5 18.5 76.5 24 76.5 32.5V86.5H64V17Z"
          fill="#086A36"
        />
        <path
          d="M72 47.5C75.8 41.2 82.5 38.0 90.0 38.0C100.8 38.0 107.8 45.4 107.8 57.5V86.5H95.3V58.8C95.3 52.0 91.6 48.2 85.8 48.2C80.0 48.2 76.5 52.0 76.5 59.0V47.5H72Z"
          fill="#086A36"
        />

        {/* Letter o with steaming food bowl */}
        <circle cx="137" cy="63" r="24.5" fill="#086A36" />

        <path
          d="M128.5 51.5C127.4 49.4 129.6 47.2 128.5 45.0"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M135.8 50.0C134.7 47.8 136.9 45.5 135.8 43.2"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M143.0 51.5C141.9 49.4 144.1 47.2 143.0 45.0"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
        />

        {/* Herbs */}
        <circle cx="147.5" cy="57.5" r="3.4" fill="#52B755" />
        <circle cx="151.0" cy="60.5" r="3.0" fill="#6FD072" />
        <circle cx="144.5" cy="59.8" r="2.6" fill="#43A047" />
        <circle cx="122.5" cy="57.5" r="1.4" fill="#6FD072" />
        <circle cx="120.2" cy="60.5" r="1.1" fill="#52B755" />

        {/* Orange food */}
        <path
          d="M121.5 63.0C124.2 55.2 144.2 55.2 147.5 63.0H121.5Z"
          fill="#F9A602"
        />
        <circle cx="130.5" cy="59.8" r="1.1" fill="#D97706" />
        <circle cx="137.5" cy="60.4" r="1.1" fill="#D97706" />

        {/* White bowl */}
        <path
          d="M118.2 63.0H153.8C153.4 72.4 146.0 78.6 136.0 78.6C126.0 78.6 118.6 72.4 118.2 63.0Z"
          fill="#FFFFFF"
        />
        <rect x="129.5" y="78.2" width="13.0" height="3.1" rx="1.5" fill="#FFFFFF" />

        {/* Letter w with extended right stroke */}
        <path
          d="M161.5 40.5L173.2 86.5H185L193.5 57.5L202 86.5H213.8L232 24"
          stroke="#086A36"
          strokeWidth="12"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Shopping cart forming K, connected to the w */}
        <g>
          {/* Continuous orange cart handle */}
          <path
            d="M232 24H244C250 24 252 28 253 34L260 66H300"
            stroke="#F9A602"
            strokeWidth="8.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Upper diagonal arm of K */}
          <path
            d="M270 56L310 24"
            stroke="#F9A602"
            strokeWidth="12"
            strokeLinecap="round"
          />

          {/* Cart basket */}
          <path
            d="M258 43H310L302 66H263L258 43Z"
            fill="#F9A602"
            stroke="#F9A602"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />

          {/* Basket grid */}
          <rect x="265" y="47" width="7" height="6" rx="1.3" fill="#FFFDF8" />
          <rect x="275" y="47" width="7" height="6" rx="1.3" fill="#FFFDF8" />
          <rect x="285" y="47" width="7" height="6" rx="1.3" fill="#FFFDF8" />
          <rect x="295" y="47" width="7" height="6" rx="1.3" fill="#FFFDF8" />

          <rect x="267" y="56" width="7" height="6" rx="1.3" fill="#FFFDF8" />
          <rect x="277" y="56" width="7" height="6" rx="1.3" fill="#FFFDF8" />
          <rect x="287" y="56" width="7" height="6" rx="1.3" fill="#FFFDF8" />
          <rect x="297" y="56" width="3" height="6" rx="1" fill="#FFFDF8" />

          {/* Wheels */}
          <circle cx="270" cy="77" r="5.5" fill="#FFFDF8" stroke="#F9A602" strokeWidth="4" />
          <circle cx="294" cy="77" r="5.5" fill="#FFFDF8" stroke="#F9A602" strokeWidth="4" />
        </g>

        {/* Letters art, positioned immediately after K */}
        <g transform="translate(-42, 0)">
          {/* Letter a */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M389.5 40.5H401.5V86.5H389.5V81.2C385.8 85.1 380.6 87.5 374.5 87.5C361.4 87.5 352.5 77.6 352.5 63.5C352.5 49.4 361.4 39.5 374.5 39.5C380.6 39.5 385.8 41.9 389.5 45.8V40.5ZM377.0 75.8C384.2 75.8 389.5 70.6 389.5 63.5C389.5 56.4 384.2 51.2 377.0 51.2C369.8 51.2 364.8 56.4 364.8 63.5C364.8 70.6 369.8 75.8 377.0 75.8Z"
            fill="#086A36"
          />

          {/* Letter r */}
          <path
            d="M409 40.5H421V47C424.2 41.8 429.4 39.5 436.2 39.5H438V51.5H434.5C426.2 51.5 421.5 56 421.5 64.5V86.5H409V40.5Z"
            fill="#086A36"
          />

          {/* Letter t */}
          <path
            d="M446 25.5H458.5V40.5H468.5V51.2H458.5V70.5C458.5 74.6 460.5 76.5 464.5 76.5H468.5V86.5H461.5C451 86.5 446 81.2 446 70.5V51.2H439.5V40.5H446V25.5Z"
            fill="#086A36"
          />
        </g>
      </svg>
    </span>
  );
};
