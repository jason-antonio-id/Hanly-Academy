import React, { useState } from 'react';
import { motion, AnimatePresence, SectionReveal, useMotionSafe } from '../../lib/motion';
import { faqItems } from '../../data/featuresData';
import { sanitizeHtml } from '../../lib/sanitize';

export const FaqSection: React.FC = () => {
  const shouldReduceMotion = useMotionSafe();
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const toggleFaq = (idx: number) => {
    setOpenFaqIndex((prev) => (prev === idx ? null : idx));
  };

  return (
    <section id="faq" className="py-10 sm:py-14">
      <SectionReveal className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-left sm:text-center mb-6 sm:mb-8">
          <div className="chinese-seal text-[12px] font-chinese mb-2">常见问题</div>
          <h2 className="text-[20px] leading-[1.3] sm:text-2xl lg:text-3xl font-semibold text-ink">
            Pertanyaan yang Sering Diajukan
          </h2>
          <p className="mt-2 text-[14px] leading-[1.65] sm:text-[15px] text-ink-muted">
            Transparansi penuh mengenai status proyek dan tujuan platform.
          </p>
        </div>

        <div className="space-y-3" id="faq-accordion">
          {faqItems.map((item, index) => {
            const isOpen = openFaqIndex === index;
            const panelId = `faq-panel-${item.id}`;
            return (
              <div
                key={item.id}
                className="bg-surface rounded-xl border border-line overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggleFaq(index)}
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  className="w-full px-4 py-3 min-h-[48px] text-left flex items-center justify-between gap-3 font-semibold text-ink text-[14px] sm:text-[15px] leading-snug hover:text-primary focus:outline-none cursor-pointer transition-colors"
                >
                  <span>{item.question}</span>
                  <span
                    className={`material-symbols-outlined text-[18px] text-ink-muted transition-transform duration-200 shrink-0 ${
                      isOpen ? 'rotate-180 text-primary' : ''
                    }`}
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      id={panelId}
                      key={item.id}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: shouldReduceMotion ? 0.01 : 0.2 }}
                      className="overflow-hidden"
                    >
                      <div
                        className="px-4 pb-4 pt-3 text-[13.5px] sm:text-[14px] text-ink-muted leading-[1.6] border-t border-line"
                        dangerouslySetInnerHTML={{ __html: sanitizeHtml(item.answer) }}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </SectionReveal>
    </section>
  );
};
