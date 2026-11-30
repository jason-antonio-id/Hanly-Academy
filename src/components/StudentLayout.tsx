import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, Outlet } from 'react-router-dom';
import { STUDENT_NAV } from '../config/nav';
import { useAuth } from '../context/AuthContext';
import { useDb, dbActions, usePresenceHeartbeat } from '../store/db';
import { Logo, Avatar } from './Branding';
import { NotificationDropdown } from './NotificationDropdown';
import { ToastContainer } from './ToastContainer';
import { CommandPalette } from './CommandPalette';
import { AppErrorBoundary } from './SystemScreens';
import { usePWAInstall } from '../utils/pwa';
import { showToast } from '../utils/toast';
import { motion, AnimatePresence, useMotionSafe, pageVariants } from '../lib/motion';
import { useIsMobile } from '../hooks/useIsMobile';
import { MobileShell } from './mobile/MobileShell';
import { OnboardingOverlay } from './mobile/OnboardingOverlay';
import { hasSeenOnboarding, markOnboardingSeen } from '../utils/prefs';
import { ConflictNoticeBanner, LocalModeNoticeBanner, SyncStatusBadge } from './SyncStatusBadge';
import { PortalSkeleton } from './PortalSkeleton';
import { useInitialSyncLoading } from '../lib/supabase/repos/shared';
import { LiveQuizBanner } from './live/LiveQuizBanner';
import { BRAND } from '../config/brand';

const BASE_DOC_TITLE = `${BRAND.full} - Portal Siswa`;

export const StudentLayout: React.FC = () => {
  const isMobile = useIsMobile();
  const { user, logout } = useAuth();
  const { db } = useDb();
  const location = useLocation();
  const navigate = useNavigate();
  const shouldReduceMotion = useMotionSafe();
  const { canInstall, promptInstall } = usePWAInstall();
  const isInitialSyncLoading = useInitialSyncLoading();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [isCmdOpen, setIsCmdOpen] = useState(false);

  const userKey = user?.email || user?.id || 'default';
  const [onboardingOpen, setOnboardingOpen] = useState(() => !hasSeenOnboarding('siswa', userKey));

  const currentStudent = user
    ? db.students.find(
        (s) => s.id === user.studentId || s.email.toLowerCase() === user.email.toLowerCase()
      )
    : null;

  usePresenceHeartbeat(currentStudent?.id, 'siswa');

  useEffect(() => {
    if (currentStudent?.id) {
      dbActions.markAllDeliveredForRole('siswa', currentStudent.id);
    }
  }, [currentStudent?.id, db.chatMessages.length]);

  const enrolledCount = currentStudent
    ? db.classes.filter((c) => c.studentIds.includes(currentStudent.id)).length
    : 0;

  const unreadChatCount = currentStudent
    ? db.chatThreads.find((t) => t.id === currentStudent.id)?.unreadForStudent || 0
    : 0;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = unreadChatCount > 0 ? `(${unreadChatCount}) ${BASE_DOC_TITLE}` : BASE_DOC_TITLE;
    return () => {
      document.title = BRAND.pageTitle;
    };
  }, [unreadChatCount]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCmdOpen((prev) => !prev);
      }
    };
    const onReplay = () => setOnboardingOpen(true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('hanly:replay-onboarding', onReplay);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('hanly:replay-onboarding', onReplay);
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  if (isMobile) {
    return <MobileShell role="siswa" />;
  }

  return (
    <AppErrorBoundary>
      <div className="h-svh h-dvh w-full overflow-hidden bg-canvas text-ink flex flex-col font-sans">
        <header className="shrink-0 h-16 z-40 bg-surface border-b border-line px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="lg:hidden p-2 rounded-lg text-ink-muted hover:bg-canvas hover:text-primary transition-colors cursor-pointer"
              aria-label="Toggle Navigation"
            >
              <span className="material-symbols-outlined text-[20px]">{isMobileMenuOpen ? 'close' : 'menu'}</span>
            </button>

            <Link to="/siswa" className="flex items-center gap-2 group">
              <Logo size="md" showSubtext={false} />
              <span className="hidden sm:inline text-xs font-medium text-primary whitespace-nowrap">
                Portal Siswa
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsCmdOpen(true)}
              aria-label="Buka Pencarian Cepat"
              className="flex items-center gap-2 px-3 py-1.5 text-xs rounded-lg bg-canvas border border-line hover:border-primary/40 text-ink-muted transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px] text-ink-subtle">search</span>
              <span className="hidden md:inline truncate max-w-[140px]">Cari materi, kuis...</span>
              <kbd className="hidden md:inline px-1.5 py-0.5 text-xs font-medium bg-surface border border-line rounded text-ink-subtle">
                Ctrl+K
              </kbd>
            </button>

            {canInstall && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await promptInstall();
                  if (ok) showToast('Hanly Academy siap digunakan sebagai aplikasi.');
                }}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary-soft border border-primary-border text-primary text-xs font-medium hover:bg-primary hover:text-white transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">install_mobile</span>
                <span>Instal</span>
              </button>
            )}

            <SyncStatusBadge compact />
            <NotificationDropdown userRole="siswa" userEmail={user?.email} />

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowProfileMenu(!showProfileMenu)}
                aria-label="Menu Profil Siswa"
                className="flex items-center gap-2 p-1 rounded-lg hover:bg-canvas transition-colors cursor-pointer"
              >
                <Avatar name={user?.name || 'Siswa'} size="sm" className="w-8 h-8 text-xs" />
                <div className="hidden sm:block text-left">
                  <p className="text-xs font-semibold text-ink leading-none">{user?.name || 'Siswa'}</p>
                  <p className="text-xs text-primary font-medium mt-0.5">
                    {currentStudent?.hskLevel ? `Siswa ${currentStudent.hskLevel}` : 'Portal Siswa'}
                  </p>
                </div>
                <span className="material-symbols-outlined text-ink-subtle text-[16px] hidden sm:inline">expand_more</span>
              </button>

              <AnimatePresence>
                {showProfileMenu && (
                  <motion.div
                    key="student-profile-menu"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: shouldReduceMotion ? 0.01 : 0.15 }}
                    className="absolute right-0 mt-2 w-56 bg-surface rounded-xl shadow-float border border-line py-2 z-50"
                  >
                    <div className="px-4 py-2 border-b border-line">
                      <p className="text-xs font-semibold text-ink">{user?.name}</p>
                      <p className="text-xs text-ink-muted truncate">{user?.email}</p>
                      <span className="inline-block mt-1 text-xs font-medium text-primary bg-primary-soft px-2 py-0.5 rounded-full">
                        {currentStudent?.hskLevel ? `Siswa ${currentStudent.hskLevel}` : 'Siswa'}
                      </span>
                    </div>
                    <Link
                      to="/siswa/pengaturan"
                      onClick={() => setShowProfileMenu(false)}
                      className="flex items-center gap-2 px-4 py-2 text-xs text-ink-muted hover:bg-primary-soft hover:text-primary transition-colors"
                    >
                      <span className="material-symbols-outlined text-[18px]">settings</span>
                      <span>Pengaturan Akun</span>
                    </Link>
                    <Link
                      to="/bantuan"
                      onClick={() => setShowProfileMenu(false)}
                      className="flex items-center gap-2 px-4 py-2 text-xs text-ink-muted hover:bg-primary-soft hover:text-primary transition-colors"
                    >
                      <span className="material-symbols-outlined text-[18px]">help</span>
                      <span>Pusat Bantuan</span>
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full text-left flex items-center gap-2 px-4 py-2 text-xs text-danger hover:bg-danger-soft transition-colors border-t border-line mt-1 pt-2 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">logout</span>
                      <span>Keluar Akun</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <div className="flex-1 flex overflow-hidden min-h-0 w-full">
          <aside
            className={`
              fixed lg:static inset-y-0 left-0 z-30 w-64 shrink-0 h-full bg-surface border-r border-line flex flex-col justify-between overflow-hidden transition-transform duration-200 ease-in-out
              ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
              pt-12 lg:pt-0
            `}
          >
            <div className="flex-1 overflow-y-auto p-4 space-y-6 custom-scrollbar">
              {(() => {
                const allNavItems = STUDENT_NAV.flatMap((s) => s.items);
                const exactMatch = allNavItems.find((i) => i.path === location.pathname);
                const activeNavPath =
                  exactMatch?.path ||
                  allNavItems
                    .filter((i) => i.path !== '/siswa' && location.pathname.startsWith(i.path + '/'))
                    .sort((a, b) => b.path.length - a.path.length)[0]?.path ||
                  '';

                return STUDENT_NAV.map((sec, idx) => (
                  <div key={idx} className="space-y-1">
                    <h3 className="px-3 text-xs font-medium text-ink-subtle">{sec.sectionTitle}</h3>
                    <nav className="space-y-1 mt-1.5">
                      {sec.items.map((item) => {
                        const isActive = item.path === activeNavPath;

                        const displayBadge =
                          item.path === '/siswa/kelas'
                            ? `${enrolledCount}`
                            : item.path === '/siswa/chat' && unreadChatCount > 0
                            ? `${unreadChatCount}`
                            : item.badge;

                      return (
                        <Link
                          key={item.path}
                          to={item.path}
                          onClick={() => setIsMobileMenuOpen(false)}
                          className={`
                            relative flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition-colors duration-150 group
                            ${isActive ? 'text-white' : 'text-ink-muted hover:text-primary hover:bg-primary-soft'}
                          `}
                        >
                          {isActive && (
                            <motion.div
                              layoutId="student-sidebar-pill"
                              className="absolute inset-0 bg-primary rounded-lg"
                              transition={{ duration: shouldReduceMotion ? 0.01 : 0.18, ease: [0.22, 1, 0.36, 1] }}
                            />
                          )}

                          <div className="relative z-10 flex items-center gap-3">
                            <span
                              className={`material-symbols-outlined text-[20px] ${
                                isActive ? 'text-white' : 'text-ink-subtle'
                              }`}
                            >
                              {item.icon}
                            </span>
                            <span>{item.title}</span>
                          </div>

                          {displayBadge && (
                            <span
                              className={`relative z-10 px-2 py-0.5 rounded-full text-xs font-semibold ${
                                isActive ? 'bg-surface/20 text-white' : 'bg-primary-soft text-primary'
                              }`}
                            >
                              {displayBadge}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </nav>
                </div>
              ));
              })()}
            </div>

            <div className="shrink-0 p-4 border-t border-line">
              <div className="bg-primary-soft rounded-xl p-4 border border-primary-border">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-primary text-white flex items-center justify-center font-semibold text-base font-chinese">
                    学
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-ink">Latihan Mandiri</h4>
                    <p className="text-xs text-ink-muted mt-0.5">Asah pemahaman kosakata &amp; soal HSK</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/siswa/latihan')}
                  className="mt-3 w-full py-2 bg-primary text-white font-medium text-xs rounded-lg hover:bg-primary-dark transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">quiz</span>
                  <span>Buka Bank Soal</span>
                </button>
              </div>
            </div>
          </aside>

          {isMobileMenuOpen && (
            <div
              onClick={() => setIsMobileMenuOpen(false)}
              className="fixed inset-0 bg-ink/40 z-20 lg:hidden"
            />
          )}

          <main
            className={
              location.pathname.startsWith('/siswa/xiaobao')
                ? 'flex-1 h-full overflow-hidden min-h-0 flex flex-col focus:outline-none'
                : 'flex-1 h-full overflow-y-auto min-h-0 p-6 lg:p-8 pb-10 focus:outline-none scroll-smooth custom-scrollbar'
            }
          >
            {!location.pathname.startsWith('/siswa/xiaobao') && (
              <>
                <ConflictNoticeBanner />
                <LocalModeNoticeBanner />
                <LiveQuizBanner />
              </>
            )}
            {isInitialSyncLoading ? (
              <PortalSkeleton />
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={location.pathname}
                  custom={Boolean(shouldReduceMotion)}
                  variants={pageVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className={
                    location.pathname.startsWith('/siswa/xiaobao')
                      ? 'w-full flex-1 min-h-0 flex flex-col'
                      : 'w-full pb-10'
                  }
                >
                  <Outlet />
                </motion.div>
              </AnimatePresence>
            )}
          </main>
        </div>

        <CommandPalette
          isOpen={isCmdOpen}
          role="siswa"
          userEmail={user?.email}
          onClose={() => setIsCmdOpen(false)}
        />

        <OnboardingOverlay
          isOpen={onboardingOpen}
          role="siswa"
          onFinish={() => {
            markOnboardingSeen('siswa', userKey);
            setOnboardingOpen(false);
          }}
        />

        <ToastContainer />
      </div>
    </AppErrorBoundary>
  );
};
