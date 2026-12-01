import React from 'react';

interface ChowKartLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'header' | 'compact' | 'hero';
  className?: string;
}

/**
 * Faithful vector reconstruction of the signature ChowKart wordmark:
 * "Ch" + [bowl-in-circle "o"] + "w" + [green 3-check clipboard] + [golden K-cart] + "art"
 */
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
        {/* Letter C — bold geometric emerald green */}
        <path
          d="M57.5 34.5C51.6 26.8 42.2 22.5 31.8 22.5C14.8 22.5 2 35.8 2 54.5C2 73.2 14.8 86.5 31.8 86.5C42.5 86.5 51.8 82.0 57.6 74.2L47.2 66.2C43.5 71.2 38.2 74.0 32.0 74.0C22.0 74.0 15.2 65.8 15.2 54.5C15.2 43.2 22.0 35.0 32.0 35.0C38.1 35.0 43.4 37.8 47.0 42.6L57.5 34.5Z"
          fill="#086A36"
        />

        {/* Letter h — geometric vertical stem with subtle leafy curved ascender tip + rounded shoulder */}
        <path
          d="M64 17C72.5 18.5 76.5 24 76.5 32.5V86.5H64V17Z"
          fill="#086A36"
        />
        <path
          d="M72 47.5C75.8 41.2 82.5 38.0 90.0 38.0C100.8 38.0 107.8 45.4 107.8 57.5V86.5H95.3V58.8C95.3 52.0 91.6 48.2 85.8 48.2C80.0 48.2 76.5 52.0 76.5 59.0V47.5H72Z"
          fill="#086A36"
        />

        {/* Letter o — Deep emerald circle with steaming white bowl of orange rice/stew + green herbs */}
        <circle cx="137" cy="63" r="24.5" fill="#086A36" />
        {/* 3 wavy steam curls */}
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
        {/* Leafy green herb garnish on right side of bowl */}
        <circle cx="147.5" cy="57.5" r="3.4" fill="#52B755" />
        <circle cx="151.0" cy="60.5" r="3.0" fill="#6FD072" />
        <circle cx="144.5" cy="59.8" r="2.6" fill="#43A047" />
        {/* Subtle green garnish flecks left */}
        <circle cx="122.5" cy="57.5" r="1.4" fill="#6FD072" />
        <circle cx="120.2" cy="60.5" r="1.1" fill="#52B755" />
        {/* Warm orange rice/soup dome */}
        <path
          d="M121.5 63.0C124.2 55.2 144.2 55.2 147.5 63.0H121.5Z"
          fill="#F9A602"
        />
        <circle cx="130.5" cy="59.8" r="1.1" fill="#D97706" />
        <circle cx="137.5" cy="60.4" r="1.1" fill="#D97706" />
        {/* Crisp white bowl + foot */}
        <path
          d="M118.2 63.0H153.8C153.4 72.4 146.0 78.6 136.0 78.6C126.0 78.6 118.6 72.4 118.2 63.0Z"
          fill="#FFFFFF"
        />
        <rect x="129.5" y="78.2" width="13.0" height="3.1" rx="1.5" fill="#FFFFFF" />

        {/* Letter w — crisp bold geometric stroke matching C/h baseline */}
        <path
          d="M161.5 40.5L173.2 86.5H185.0L193.5 57.5L202.0 86.5H213.8L225.5 40.5H213.2L206.8 68.2L198.8 40.5H188.2L180.2 68.2L173.8 40.5H161.5Z"
          fill="#086A36"
        />

        {/* CHECKLIST CLIPBOARD RIGHT BETWEEN "Chow" and "Kart" */}
        <g transform="translate(226, 17)">
          {/* Outer rounded green clipboard */}
          <rect
            x="3"
            y="11"
            width="50"
            height="66"
            rx="8.5"
            fill="#FFFFFF"
            stroke="#086A36"
            strokeWidth="5.4"
          />
          {/* Solid rounded clip bump on top */}
          <rect x="18" y="4.5" width="20" height="10.5" rx="4.5" fill="#086A36" />
          <circle cx="28" cy="4.2" r="4.2" fill="#086A36" />
          {/* Row 1: Check + Horizontal bar */}
          <path
            d="M11.5 31.0L15.6 35.0L23.5 26.2"
            stroke="#086A36"
            strokeWidth="4.0"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="28" y="29.0" width="17" height="4.4" rx="2.2" fill="#086A36" />
          {/* Row 2: Check + Horizontal bar */}
          <path
            d="M11.5 46.0L15.6 50.0L23.5 41.2"
            stroke="#086A36"
            strokeWidth="4.0"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="28" y="44.0" width="17" height="4.4" rx="2.2" fill="#086A36" />
          {/* Row 3: Check + Horizontal bar */}
          <path
            d="M11.5 61.0L15.6 65.0L23.5 56.2"
            stroke="#086A36"
            strokeWidth="4.0"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="28" y="59.0" width="17" height="4.4" rx="2.2" fill="#086A36" />
        </g>

        {/* SHOPPING CART FORMING THE LETTER "K" OF "Kart" (Golden Mango Orange) */}
        <g transform="translate(277, 13)">
          {/* Top handle + vertical K spine + lower base */}
          <path
            d="M3 10H18.5C22.2 10 24.5 12.6 25.4 16.5L32.0 62.5H75.5"
            stroke="#F9A602"
            strokeWidth="8.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Bold upward diagonal arm of "K" */}
          <path
            d="M36 47L76 14.5"
            stroke="#F9A602"
            strokeWidth="12.5"
            strokeLinecap="round"
          />
          {/* Basket grid body */}
          <path
            d="M29 36.5H78.5L73.5 61.5H32.5L29 36.5Z"
            fill="#F9A602"
            stroke="#F9A602"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {/* 2x4 perforated grid cutouts inside basket */}
          <rect x="35.0" y="40.5" width="7.8" height="6.2" rx="1.4" fill="#FFFDF8" />
          <rect x="45.2" y="40.5" width="7.8" height="6.2" rx="1.4" fill="#FFFDF8" />
          <rect x="55.4" y="40.5" width="7.8" height="6.2" rx="1.4" fill="#FFFDF8" />
          <rect x="65.6" y="40.5" width="7.4" height="6.2" rx="1.4" fill="#FFFDF8" />

          <rect x="36.0" y="49.5" width="7.4" height="6.2" rx="1.4" fill="#FFFDF8" />
          <rect x="45.8" y="49.5" width="7.4" height="6.2" rx="1.4" fill="#FFFDF8" />
          <rect x="55.6" y="49.5" width="7.4" height="6.2" rx="1.4" fill="#FFFDF8" />
          <rect x="65.2" y="49.5" width="6.8" height="6.2" rx="1.4" fill="#FFFDF8" />

          {/* Two crisp ring wheels */}
          <circle cx="40" cy="75.5" r="6.2" fill="#FFFDF8" stroke="#F9A602" strokeWidth="4.8" />
          <circle cx="65" cy="75.5" r="6.2" fill="#FFFDF8" stroke="#F9A602" strokeWidth="4.8" />
        </g>

        {/* Letter a — crisp geometric single-story 'a' on exact baseline y=86.5 */}
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M389.5 40.5H401.5V86.5H389.5V81.2C385.8 85.1 380.6 87.5 374.5 87.5C361.4 87.5 352.5 77.6 352.5 63.5C352.5 49.4 361.4 39.5 374.5 39.5C380.6 39.5 385.8 41.9 389.5 45.8V40.5ZM377.0 75.8C384.2 75.8 389.5 70.6 389.5 63.5C389.5 56.4 384.2 51.2 377.0 51.2C369.8 51.2 364.8 56.4 364.8 63.5C364.8 70.6 369.8 75.8 377.0 75.8Z"
          fill="#086A36"
        />

        {/* Letter r — geometric bold shoulder */}
        <path
          d="M409 40.5H421V47.0C424.2 41.8 429.4 39.5 436.2 39.5H438V51.5H434.5C426.2 51.5 421.5 56.0 421.5 64.5V86.5H409V40.5Z"
          fill="#086A36"
        />

        {/* Letter t — geometric bold stem + clean crossbar */}
        <path
          d="M446 25.5H458.5V40.5H468.5V51.2H458.5V70.5C458.5 74.6 460.5 76.5 464.5 76.5H468.5V86.5H461.5C451.0 86.5 446 81.2 446 70.5V51.2H439.5V40.5H446V25.5Z"
          fill="#086A36"
        />
      </svg>
    </span>
  );
};
