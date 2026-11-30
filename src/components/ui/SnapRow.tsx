import React from 'react';

export interface SnapRowProps {
  children: React.ReactNode;
  className?: string;
  desktopGridClassName?: string;
  ariaLabel?: string;
}

export const SnapRow: React.FC<SnapRowProps> = ({
  children,
  className = '',
  desktopGridClassName = 'sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:gap-3 sm:overflow-visible sm:mx-0 sm:px-0',
  ariaLabel,
}) => {
  return (
    <div
      data-snap-carousel="1"
      aria-label={ariaLabel}
      className={`flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-4 px-4 pb-1 ${desktopGridClassName} ${className}`}
    >
      {children}
    </div>
  );
};
