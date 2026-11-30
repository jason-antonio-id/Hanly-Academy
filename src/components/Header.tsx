import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Logo } from './Branding';
import { BottomSheet } from './mobile/BottomSheet';
import { AnimatePresence, motion, useMotionSafe } from '../lib/motion';

const NAV_ITEMS = [
  { label: 'Beranda', target: 'beranda', icon: 'home' },
  { label: 'Program', target: 'program', icon: 'school' },
  { label: 'Latihan', target: 'latihan', icon: 'quiz' },
  { label: 'Tentang', target: 'tentang', icon: 'info' },
  { label: 'FAQ', target: 'faq', icon: 'help' },
] as const;

type SectionId = (typeof NAV_ITEMS)[number]['target'] | 'waitlist';

export const Header: React.FC = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<SectionId>('beranda');
  const [heroOutOfView, setHeroOutOfView] = useState(false);
  const [waitlistVisible, setWaitlistVisible] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const headerRef = useRef<HTMLElement>(null);
  const shouldReduceMotion = useMotionSafe();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isHomePage = location.pathname === '/';

  const handleLogout = () => {
    setMobileMenuOpen(false);
    logout();
    navigate('/login');
  };

  const scrollToSection = (sectionId: string) => {
    setMobileMenuOpen(false);
    const performScroll = () => {
      const el = document.getElementById(sectionId);
      if (!el) return;
      const headerHeight = headerRef.current?.getBoundingClientRect().height ?? 60;
      const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY - headerHeight - 8);
      window.scrollTo({
        top,
        behavior: shouldReduceMotion ? 'auto' : 'smooth',
      });
    };

    if (location.pathname === '/') {
      window.setTimeout(performScroll, 60);
      return;
    }

    navigate(`/#${sectionId}`);
    window.setTimeout(performScroll, 180);
  };

  // Scroll to hash if arriving on `/` with `#section`
  useEffect(() => {
    if (!isHomePage || !location.hash) return;
    const id = location.hash.replace('#', '');
    if (!id) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(id);
      if (!el) return;
      const headerHeight = headerRef.current?.getBoundingClientRect().height ?? 60;
      const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY - headerHeight - 8);
      window.scrollTo({ top, behavior: shouldReduceMotion ? 'auto' : 'smooth' });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [isHomePage, location.hash, shouldReduceMotion]);

  // Active section spy + hero/waitlist visibility for sticky mobile CTA bar
  useEffect(() => {
    if (!isHomePage || typeof window === 'undefined') {
      setHeroOutOfView(false);
      setWaitlistVisible(false);
      return;
    }

    const sectionOrder: SectionId[] = ['beranda', 'program', 'latihan', 'tentang', 'waitlist', 'faq'];

    const updateVisibilityAndActive = () => {
      const headerHeight = headerRef.current?.getBoundingClientRect().height ?? 56;

      const heroEl = document.getElementById('beranda');
      if (heroEl) {
        const heroRect = heroEl.getBoundingClientRect();
        setHeroOutOfView(heroRect.bottom < headerHeight + 24);
      }

      const waitlistEl = document.getElementById('waitlist');
      if (waitlistEl) {
        const wRect = waitlistEl.getBoundingClientRect();
        const vh = window.innerHeight;
        setWaitlistVisible(wRect.top < vh - 60 && wRect.bottom > headerHeight + 20);
      }

      const scrollCursor = window.scrollY + headerHeight + 90;
      let current: SectionId = 'beranda';
      for (const id of sectionOrder) {
        const el = document.getElementById(id);
        if (!el) continue;
        const offsetTop = el.getBoundingClientRect().top + window.scrollY;
        if (scrollCursor >= offsetTop) {
          current = id;
        }
      }
      setActiveSection(current);
    };

    updateVisibilityAndActive();
    window.addEventListener('scroll', updateVisibilityAndActive, { passive: true });
    window.addEventListener('resize', updateVisibilityAndActive);
    const mo = new MutationObserver(updateVisibilityAndActive);
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.removeEventListener('scroll', updateVisibilityAndActive);
      window.removeEventListener('resize', updateVisibilityAndActive);
      mo.disconnect();
    };
  }, [isHomePage]);

  // Detect software keyboard open (visualViewport resize or active form input focus)
  useEffect(() => {
    if (!isHomePage || typeof window === 'undefined') {
      setKeyboardOpen(false);
      return;
    }

    const baselineHeight = window.innerHeight;
    const isFormEl = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (tag === 'INPUT') {
        const t = (el as HTMLInputElement).type;
        return t !== 'checkbox' && t !== 'radio' && t !== 'button' && t !== 'submit';
      }
      return false;
    };

    const onFocusIn = (e: FocusEvent) => {
      if (isFormEl(e.target)) setKeyboardOpen(true);
    };
    const onFocusOut = () => {
      window.setTimeout(() => {
        if (!isFormEl(document.activeElement)) {
          setKeyboardOpen(false);
        }
      }, 120);
    };
    const onViewportResize = () => {
      if (!window.visualViewport) return;
      if (baselineHeight - window.visualViewport.height > 150) {
        setKeyboardOpen(true);
      } else if (!isFormEl(document.activeElement)) {
        setKeyboardOpen(false);
      }
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    window.visualViewport?.addEventListener('resize', onViewportResize);

    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      window.visualViewport?.removeEventListener('resize', onViewportResize);
    };
  }, [isHomePage]);

  const showStickyWaitlistBar =
    isHomePage && heroOutOfView && !waitlistVisible && !keyboardOpen && !mobileMenuOpen;

  return (
    <>
      <header
        ref={headerRef}
        className="sticky top-0 z-50 bg-canvas/95 backdrop-blur-md border-b border-line pt-safe"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-2 md:gap-4 lg:gap-6 h-14 md:h-[68px]">
            {/* Zone 1: Brand mark (28px on mobile) + wordmark */}
            <Link
              to="/"
              onClick={() => scrollToSection('beranda')}
              className="flex items-center shrink-0 min-h-[44px]"
            >
              <span className="lg:hidden">
                <Logo size="sm" showSubtext={false} />
              </span>
              <span className="hidden lg:inline-flex">
                <Logo size="md" showSubtext={false} />
              </span>
            </Link>

            {/* Zone 2: Desktop Navigation Links */}
            <nav
              className="hidden md:flex items-center gap-0.5 lg:gap-2 text-[13px] lg:text-[14px] font-medium"
              aria-label="Navigasi Utama"
            >
              {NAV_ITEMS.map((item) => {
                const isActive = isHomePage && activeSection === item.target;
                return (
                  <button
                    key={item.target}
                    type="button"
                    onClick={() => scrollToSection(item.target)}
                    aria-current={isActive ? 'location' : undefined}
                    className={`relative px-2.5 lg:px-3.5 py-2 min-h-[44px] rounded-[10px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'text-primary font-semibold bg-primary-soft/60'
                        : 'text-ink-muted hover:text-ink hover:bg-surface-muted/60 font-medium'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Desktop Action */}
            <div className="hidden md:flex items-center gap-2 shrink-0">
              {user ? (
                <div className="flex items-center gap-1.5 lg:gap-2">
                  <Link
                    to={user.role === 'guru' ? '/guru' : '/siswa'}
                    className="flex items-center gap-1.5 min-h-[44px] px-3 lg:px-3.5 py-2 rounded-[10px] bg-primary-soft text-primary-dark text-[13px] font-semibold border border-primary-border hover:bg-primary hover:text-surface transition-colors whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-[18px]">space_dashboard</span>
                    <span>Portal {user.role === 'guru' ? 'Guru' : 'Siswa'}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    title="Keluar"
                    aria-label="Keluar"
                    className="w-11 h-11 rounded-[10px] text-ink-muted hover:text-primary-dark hover:bg-surface-muted/70 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">logout</span>
                  </button>
                </div>
              ) : (
                <Link
                  to="/login"
                  className="min-h-[44px] inline-flex items-center px-2.5 lg:px-3.5 py-2 rounded-[10px] text-[13px] lg:text-[14px] font-semibold text-ink hover:text-primary hover:bg-primary-soft/60 transition-colors whitespace-nowrap"
                >
                  Masuk
                </Link>
              )}
              <button
                type="button"
                onClick={() => scrollToSection('waitlist')}
                className="min-h-[44px] inline-flex items-center justify-center px-3 lg:px-4 rounded-[10px] font-semibold text-[13px] lg:text-[14px] bg-primary text-surface hover:bg-primary-dark transition-colors cursor-pointer tap-press whitespace-nowrap"
              >
                <span className="lg:hidden">Waitlist</span>
                <span className="hidden lg:inline">Gabung Waitlist</span>
              </button>
            </div>

            {/* Mobile Right Side: Compact 36px "Gabung" CTA + 44px Menu Icon Button */}
            <div className="flex items-center gap-2 md:hidden shrink-0">
              <button
                type="button"
                onClick={() => scrollToSection('waitlist')}
                className="relative h-9 px-3.5 rounded-[10px] bg-primary text-surface text-[13px] font-semibold inline-flex items-center justify-center hover:bg-primary-dark transition-colors cursor-pointer tap-press whitespace-nowrap after:content-[''] after:absolute after:-inset-y-1 after:-inset-x-0.5"
              >
                Gabung
              </button>
              <button
                onClick={() => setMobileMenuOpen(true)}
                type="button"
                className="w-11 h-11 -mr-1.5 rounded-[10px] text-ink hover:text-primary hover:bg-primary-soft/60 flex items-center justify-center focus:outline-none cursor-pointer tap-press"
                aria-label="Buka menu navigasi"
                aria-expanded={mobileMenuOpen}
              >
                <span className="material-symbols-outlined text-[22px]">menu</span>
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Sheet Menu (Spring Animated BottomSheet via createPortal) */}
        <BottomSheet
          isOpen={mobileMenuOpen}
          onClose={() => setMobileMenuOpen(false)}
          title="Menu Navigasi"
        >
          <div className="space-y-3">
            <nav aria-label="Menu navigasi ponsel" className="divide-y divide-line rounded-xl border border-line bg-surface overflow-hidden">
              {NAV_ITEMS.map((item) => {
                const isActive = isHomePage && activeSection === item.target;
                return (
                  <button
                    key={item.target}
                    type="button"
                    onClick={() => scrollToSection(item.target)}
                    aria-current={isActive ? 'location' : undefined}
                    className={`w-full min-h-[48px] px-4 py-3 text-left flex items-center justify-between text-[14px] transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-primary-soft text-primary font-semibold'
                        : 'text-ink font-medium active:bg-surface-muted'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span
                        className={`material-symbols-outlined text-[20px] ${
                          isActive ? 'text-primary' : 'text-ink-muted'
                        }`}
                      >
                        {item.icon}
                      </span>
                      <span>{item.label}</span>
                    </span>
                    <span
                      className={`material-symbols-outlined text-[18px] ${
                        isActive ? 'text-primary' : 'text-ink-muted'
                      }`}
                    >
                      {isActive ? 'check' : 'chevron_right'}
                    </span>
                  </button>
                );
              })}
            </nav>

            {user ? (
              <div className="space-y-2 pt-1">
                <Link
                  to={user.role === 'guru' ? '/guru' : '/siswa'}
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full min-h-[44px] h-[44px] px-4 rounded-[10px] bg-primary text-surface text-[14px] font-semibold flex items-center justify-between tap-press"
                >
                  <span className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[20px]">space_dashboard</span>
                    <span>Buka Portal {user.role === 'guru' ? 'Guru' : 'Siswa'}</span>
                  </span>
                  <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full min-h-[44px] h-[44px] px-4 rounded-[10px] bg-transparent border border-line text-[14px] font-semibold text-ink hover:text-primary flex items-center justify-center gap-2 cursor-pointer tap-press"
                >
                  <span className="material-symbols-outlined text-[18px]">logout</span>
                  <span>Keluar ({user.name})</span>
                </button>
              </div>
            ) : (
              <div className="pt-1">
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full min-h-[44px] h-[44px] px-4 rounded-[10px] bg-transparent border border-line text-[14px] font-semibold text-ink hover:border-primary hover:text-primary flex items-center justify-center gap-2 tap-press"
                >
                  <span className="material-symbols-outlined text-[18px]">login</span>
                  <span>Masuk</span>
                </Link>
              </div>
            )}
          </div>
        </BottomSheet>
      </header>

      {/* Slim Sticky Mobile Bottom CTA Bar after Hero scrolls out of view */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showStickyWaitlistBar && (
              <motion.div
                key="sticky-waitlist-bar"
                initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 56 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 56 }}
                transition={{
                  duration: shouldReduceMotion ? 0.01 : 0.2,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-surface/95 backdrop-blur-md border-t border-line px-4 py-2 pb-safe"
              >
                <button
                  type="button"
                  onClick={() => scrollToSection('waitlist')}
                  className="w-full h-[44px] min-h-[44px] px-4 rounded-[10px] bg-primary text-surface text-[14px] font-semibold flex items-center justify-center gap-2 hover:bg-primary-dark transition-colors cursor-pointer tap-press"
                >
                  <span>Gabung Waitlist</span>
                  <span className="material-symbols-outlined text-[18px]">arrow_downward</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
};
