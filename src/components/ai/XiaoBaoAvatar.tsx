import React from 'react';

interface XiaoBaoAvatarProps {
  size?: number;
  className?: string;
}

// Flat geometric Xiao Bao mascot using CSS token classes only (0 hex literals).
export const XiaoBaoAvatar: React.FC<XiaoBaoAvatarProps> = ({ size = 40, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label="Maskot Xiao Bao Hanly Academy"
      className={`shrink-0 ${className}`}
    >
      <circle cx="32" cy="32" r="30" className="fill-primary-soft stroke-primary-border" strokeWidth="2" />
      <circle cx="17" cy="18" r="7" className="fill-primary" />
      <circle cx="47" cy="18" r="7" className="fill-primary" />
      <circle cx="17" cy="18" r="3.5" className="fill-surface" />
      <circle cx="47" cy="18" r="3.5" className="fill-surface" />
      <ellipse cx="32" cy="35" rx="19" ry="16" className="fill-surface stroke-line" strokeWidth="1.5" />
      <circle cx="24" cy="33" r="3" className="fill-ink" />
      <circle cx="40" cy="33" r="3" className="fill-ink" />
      <circle cx="25" cy="32" r="1" className="fill-surface" />
      <circle cx="41" cy="32" r="1" className="fill-surface" />
      <ellipse cx="32" cy="38" rx="3" ry="2" className="fill-primary" />
      <path d="M27 42 Q32 46 37 42" className="stroke-ink" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M26 15 H38 L35 20 H29 Z" className="fill-primary" />
    </svg>
  );
};
