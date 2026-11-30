import React from 'react';
import { Outlet } from 'react-router-dom';
import { Header } from './Header';
import { Footer } from './Footer';
import { AppErrorBoundary } from './SystemScreens';

export const Layout: React.FC = () => {
  return (
    <AppErrorBoundary>
      <div className="min-h-dvh flex flex-col bg-canvas text-ink antialiased overflow-x-clip">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[200] focus:min-h-[44px] focus:inline-flex focus:items-center focus:px-4 focus:py-2 focus:rounded-[10px] focus:bg-primary focus:text-surface focus:text-sm focus:font-semibold"
        >
          Langsung ke konten utama
        </a>
        <Header />
        <main id="main-content" tabIndex={-1} className="flex-grow focus:outline-none">
          <Outlet />
        </main>
        <Footer />
      </div>
    </AppErrorBoundary>
  );
};
