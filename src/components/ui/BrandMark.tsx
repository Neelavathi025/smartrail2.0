interface BrandMarkProps {
  variant?: 'light' | 'dark';
  showIcon?: boolean;
}

export function BrandMark({ variant = 'dark', showIcon = true }: BrandMarkProps) {
  const titleClass = variant === 'light' ? 'text-white' : 'text-[#17365D]';
  const subClass = variant === 'light' ? 'text-[#E5B52B]' : 'text-[#8C6300]';
  const badgeBg = variant === 'light' ? '#E5B52B' : '#17365D';
  const badgeFg = variant === 'light' ? '#17365D' : '#E5B52B';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      {showIcon && (
        <svg
          width="30"
          height="26"
          viewBox="0 0 30 26"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <rect width="30" height="26" rx="2" fill={badgeBg} />
          <rect x="3" y="3" width="24" height="20" rx="1" stroke={badgeFg} strokeWidth="1.2" opacity="0.55" />
          <path d="M8 18L11.5 8H18.5L22 18" stroke={badgeFg} strokeWidth="2" strokeLinecap="square" />
          <path d="M7 18H23" stroke={badgeFg} strokeWidth="2" />
          <path d="M10.5 14H19.5" stroke={badgeFg} strokeWidth="1.5" />
        </svg>
      )}
      <span className="flex flex-col leading-none text-left">
        <span
          className={`font-display text-xl font-extrabold uppercase tracking-wider whitespace-nowrap shrink-0 ${titleClass}`}
        >
          SmartRail <span className="font-mono text-sm font-semibold align-middle">2.0</span>
        </span>
        <span className={`text-[9px] font-semibold uppercase tracking-[0.14em] mt-0.5 ${subClass}`}>
          Digital Railway Platform
        </span>
      </span>
    </span>
  );
}
