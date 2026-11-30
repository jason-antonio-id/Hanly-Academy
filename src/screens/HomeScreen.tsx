import React, { Suspense } from 'react';
import { HeroSection } from './home/HeroSection';

const PillarsSection = React.lazy(() =>
  import('./home/PillarsSection').then((m) => ({ default: m.PillarsSection }))
);
const ProgramSection = React.lazy(() =>
  import('./home/ProgramSection').then((m) => ({ default: m.ProgramSection }))
);
const QuizPreviewSection = React.lazy(() =>
  import('./home/QuizPreviewSection').then((m) => ({ default: m.QuizPreviewSection }))
);
const AboutSection = React.lazy(() =>
  import('./home/AboutSection').then((m) => ({ default: m.AboutSection }))
);
const WaitlistSection = React.lazy(() =>
  import('./home/WaitlistSection').then((m) => ({ default: m.WaitlistSection }))
);
const FaqSection = React.lazy(() =>
  import('./home/FaqSection').then((m) => ({ default: m.FaqSection }))
);

const SectionPlaceholder: React.FC<{ id?: string; heightClass?: string }> = ({
  id,
  heightClass = 'min-h-[260px]',
}) => (
  <div id={id} className={`py-10 px-4 max-w-7xl mx-auto ${heightClass}`} aria-hidden="true" />
);

export const HomeScreen: React.FC = () => {
  return (
    <div className="bg-canvas text-ink antialiased min-h-dvh selection:bg-primary-soft selection:text-primary-dark">
      <HeroSection />
      <Suspense fallback={<SectionPlaceholder />}>
        <PillarsSection />
      </Suspense>
      <Suspense fallback={<SectionPlaceholder id="program" />}>
        <ProgramSection />
      </Suspense>
      <Suspense fallback={<SectionPlaceholder id="latihan" />}>
        <QuizPreviewSection />
      </Suspense>
      <Suspense fallback={<SectionPlaceholder id="tentang" />}>
        <AboutSection />
      </Suspense>
      <Suspense fallback={<SectionPlaceholder id="waitlist" />}>
        <WaitlistSection />
      </Suspense>
      <Suspense fallback={<SectionPlaceholder id="faq" />}>
        <FaqSection />
      </Suspense>
    </div>
  );
};
