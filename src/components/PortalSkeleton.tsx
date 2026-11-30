import React from 'react';

export const PortalSkeleton: React.FC = () => {
  return (
    <div className="space-y-5 max-w-6xl mx-auto animate-pulse" aria-busy="true" aria-label="Memuat konten">
      <div className="bg-surface rounded-xl p-5 border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2.5 w-full sm:w-2/3">
          <div className="h-3 w-28 bg-canvas rounded-full" />
          <div className="h-6 w-3/4 bg-canvas rounded-lg" />
          <div className="h-3 w-1/2 bg-canvas rounded-full" />
        </div>
        <div className="h-10 w-36 bg-primary-soft rounded-lg shrink-0" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="bg-surface rounded-xl p-5 border border-line space-y-3">
            <div className="h-3 w-24 bg-canvas rounded-full" />
            <div className="h-6 w-1/2 bg-canvas rounded-lg" />
            <div className="h-3 w-2/3 bg-canvas rounded-full" />
          </div>
        ))}
      </div>

      <div className="bg-surface rounded-xl p-5 border border-line space-y-3">
        <div className="h-4 w-40 bg-canvas rounded-full" />
        <div className="h-16 w-full bg-canvas rounded-xl" />
        <div className="h-16 w-full bg-canvas rounded-xl" />
      </div>
    </div>
  );
};
