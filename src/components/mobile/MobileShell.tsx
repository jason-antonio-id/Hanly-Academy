import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, Outlet } from 'react-router-dom';
import { motion, useMotionSafe } from '../../lib/motion';
import { useAuth } from '../../context/AuthContext';
import { isNotificationVisibleTo, useDb } from '../../store/db';
import { useScrollRestoration } from '../../hooks/useScrollRestoration';
import { useVisualViewport } from '../../hooks/useVisualViewport';
import { Avatar } from '../Branding';
import { BottomSheet } from './BottomSheet';
import { NotificationCenterModal } from '../NotificationCenterModal';
import { CommandPalette } from '../CommandPalette';
import { ToastContainer } from '../ToastContainer';
import { MobileHomeSiswa } from './MobileHomeSiswa';
import { MobileHomeGuru } from './MobileHomeGuru';
import { OnboardingOverlay } from './OnboardingOverlay';
import { hasSeenOnboarding, markOnboardingSeen } from '../../utils/prefs';
import { ConflictNoticeBanner, LocalModeNoticeBanner, SyncStatusBadge } from '../SyncStatusBadge';
import { PortalSkeleton } from '../PortalSkeleton';
import { useInitialSyncLoading } from '../../lib/supabase/repos/shared';
import { LiveQuizBanner } from '../live/LiveQuizBanner';

interface MobileShellProps {
  role: 'siswa' | 'guru';
}

function getMobileRouteTitle(pathname: string, role: 'siswa' | 'guru'): string {
  if (pathname === '/bantuan') return 'Pusat Bantuan';
  if (pathname === '/siswa/kelas') return 'Kelas Saya';
  if (pathname === '/siswa/jadwal') return 'Jadwal Belajar';
  if (pathname === '/siswa/materi') return 'Materi HSK';
  if (pathname === '/siswa/latihan') return 'Kuis & Latihan';
  if (pathname === '/siswa/progres') return 'Progres Belajar';
  if (pathname === '/siswa/flashcard') return 'Flashcard';
  if (pathname === '/siswa/catatan') return 'Catatan Saya';
  if (pathname === '/siswa/sertifikat') return 'Sertifikat HSK';
  if (pathname === '/siswa/pengaturan') return 'Pengaturan';
  if (pathname === '/siswa/chat') return 'Chat Laoshi';
  if (pathname.startsWith('/siswa/ruang/')) return 'Ruang Kelas Live';
  if (pathname.startsWith('/siswa/live')) return 'Kuis Live';
  if (pathname.startsWith('/siswa/latihan/ucapan')) return 'Speaking Coach';
  if (pathname === '/siswa/fotokata' || pathname === '/siswa/foto') return 'Foto Kata (AI)';
  if (pathname.startsWith('/siswa/xiaobao')) return 'Tutor Xiao Bao';

  if (pathname === '/guru/kelas') return 'Kelola Kelas';
  if (pathname === '/guru/jadwal') return 'Jadwal Mengajar';
  if (pathname === '/guru/materi') return 'Materi Modul';
  if (pathname === '/guru/materi/baru' || pathname.endsWith('/edit')) return 'Editor Materi';
  if (pathname === '/guru/latihan') return 'Bank Soal & Kuis';
  if (pathname === '/guru/latihan/baru' || pathname.startsWith('/guru/latihan/')) return 'Editor Kuis';
  if (pathname === '/guru/penilaian') return 'Penilaian';
  if (pathname === '/guru/nilai') return 'Nilai & Presensi';
  if (pathname === '/guru/catatan') return 'Catatan Siswa';
  if (pathname === '/guru/pengumuman') return 'Pengumuman';
  if (pathname === '/guru/profil') return 'Profil Pengajar';
  if (pathname === '/guru/pengaturan') return 'Pengaturan';
  if (pathname.startsWith('/guru/ai')) return 'Asisten AI';
  if (pathname.startsWith('/guru/asisten')) return 'Chat Asisten Guru';
  if (pathname.startsWith('/guru/chat')) return 'Pesan Siswa';
  if (pathname.startsWith('/guru/ruang/')) return 'Ruang Mengajar';
  if (pathname.startsWith('/guru/live')) return 'Kuis Live';
  if (pathname === '/guru/waitlist') return 'Waitlist Rilis';

  return role === 'guru' ? 'Portal Pengajar' : 'Portal Siswa';
}

export const MobileShell: React.FC<MobileShellProps> = ({ role }) => {
  const { user, logout } = useAuth();
  const { db } = useDb();
  const location = useLocation();
  const navigate = useNavigate();
  const mainScrollRef = useRef<HTMLElement>(null);
  const { keyboardOffset } = useVisualViewport();
  const reduced = useMotionSafe();
  const isInitialSyncLoading = useInitialSyncLoading();

  const [notificationOpen, setNotificationOpen] = useState(false);
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);

  const userKey = user?.email || user?.id || 'default';
  const [onboardingOpen, setOnboardingOpen] = useState(() => !hasSeenOnboarding(role, userKey));

  useEffect(() => {
    const onReplay = () => setOnboardingOpen(true);
    window.addEventListener('hanly:replay-onboarding', onReplay);
    return () => window.removeEventListener('hanly:replay-onboarding', onReplay);
  }, []);

  useScrollRestoration(mainScrollRef);

  const userEmail = user?.email || '';
  const userId = user?.id || '';
  const currentStudent =
    role === 'siswa' && user
      ? db.students.find(
          (s) =>
            (userId && s.id === userId) ||
            (user.studentId && s.id === user.studentId) ||
            s.email.toLowerCase() === userEmail.toLowerCase()
        )
      : null;
  const visibilityStudent =
    currentStudent || (role === 'siswa' && userId ? { id: userId } : null);

  const unreadChatCount =
    role === 'siswa' && currentStudent
      ? db.chatThreads.find((t) => t.id === currentStudent.id)?.unreadForStudent || 0
      : role === 'guru'
      ? db.chatThreads.reduce((acc, t) => acc + (t.unreadForTeacher || 0), 0)
      : 0;

  const userNotifications = useMemo(
    () => db.notifications.filter((n) => isNotificationVisibleTo(n, role, visibilityStudent, db)),
    [db, role, visibilityStudent]
  );

  const unreadNotifCount = useMemo(
    () =>
      userNotifications.filter(
        (n) =>
          !(
            (userId ? n.readBy.includes(userId) : false) ||
            (userEmail ? n.readBy.includes(userEmail) : false)
          )
      ).length,
    [userNotifications, userEmail, userId]
  );

  const isHome = location.pathname === (role === 'guru' ? '/guru' : '/siswa');
  const isCustomHeaderRoute =
    location.pathname === '/siswa/jadwal' ||
    location.pathname === '/guru/jadwal' ||
    location.pathname === '/siswa/chat' ||
    location.pathname.startsWith('/guru/chat') ||
    location.pathname.startsWith('/siswa/ruang/') ||
    location.pathname.startsWith('/siswa/xiaobao') ||
    location.pathname.startsWith('/guru/asisten');

  const isChatRoute =
    location.pathname === '/siswa/chat' ||
    location.pathname.startsWith('/guru/chat') ||
    location.pathname.startsWith('/siswa/xiaobao') ||
    location.pathname.startsWith('/guru/asisten');

  const isFocusScreen =
    keyboardOffset > 0 ||
    location.pathname.includes('/ujian/') ||
    location.pathname.startsWith('/guru/latihan/') ||
    location.pathname.includes('/ruang/') ||
    location.pathname.includes('/live') ||
    location.pathname.includes('/xiaobao') ||
    location.pathname.includes('/asisten') ||
    (role === 'guru' && location.pathname.startsWith('/guru/chat/'));

  const pageTitle = getMobileRouteTitle(location.pathname, role);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(role === 'guru' ? '/guru' : '/siswa');
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="h-dvh w-full bg-canvas text-ink flex flex-col font-sans relative overflow-hidden">
      {!isHome && !isCustomHeaderRoute && (
        <header className="shrink-0 z-40 bg-primary text-white px-3 pt-safe py-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleBack}
            className="w-11 h-11 rounded-full bg-surface/15 hover:bg-surface/25 text-white flex items-center justify-center transition-colors cursor-pointer tap-press shrink-0"
            aria-label="Kembali"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>

          <span className="font-semibold text-base text-white truncate">{pageTitle}</span>

          <div className="flex items-center gap-1.5 shrink-0">
            <SyncStatusBadge compact />
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="w-11 h-11 rounded-full bg-surface/15 hover:bg-surface/25 text-white flex items-center justify-center transition-colors cursor-pointer tap-press"
              aria-label="Cari"
            >
              <span className="material-symbols-outlined text-[20px]">search</span>
            </button>
            <button
              type="button"
              onClick={() => setNotificationOpen(true)}
              className="w-11 h-11 rounded-full bg-surface/15 hover:bg-surface/25 text-white flex items-center justify-center transition-colors cursor-pointer relative tap-press"
              aria-label="Notifikasi"
            >
              <span className="material-symbols-outlined text-[20px]">notifications</span>
              {unreadNotifCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-4 h-4 px-1 rounded-full bg-surface text-primary text-xs font-semibold flex items-center justify-center leading-none">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              )}
            </button>
          </div>
        </header>
      )}

      <main
        ref={mainScrollRef}
        className={`flex-1 min-h-0 overscroll-y-none ${
          isChatRoute
            ? 'overflow-hidden flex flex-col'
            : `overflow-y-auto ${!isHome && !isCustomHeaderRoute ? 'px-4 pt-4 ' : ''}${
                isFocusScreen ? 'pb-4 pb-safe' : 'pb-20 pb-safe'
              }`
        }`}
      >
        {!isChatRoute && !isHome && (
          <>
            <ConflictNoticeBanner />
            <LocalModeNoticeBanner />
          </>
        )}
        {role === 'siswa' && !isChatRoute && (
          <div className={isHome ? 'px-4 pt-3' : ''}>
            <LiveQuizBanner />
          </div>
        )}
        {isInitialSyncLoading ? (
          <div className={isHome ? 'p-4' : ''}>
            <PortalSkeleton />
          </div>
        ) : isHome ? (
          role === 'guru' ? (
            <MobileHomeGuru
              user={user}
              onOpenNotifications={() => setNotificationOpen(true)}
              onOpenProfile={() => setProfileSheetOpen(true)}
            />
          ) : (
            <MobileHomeSiswa
              user={user}
              onOpenNotifications={() => setNotificationOpen(true)}
              onOpenProfile={() => setProfileSheetOpen(true)}
            />
          )
        ) : (
          <Outlet />
        )}
      </main>

      {!isFocusScreen && (
        <nav
          aria-label="Navigasi Bawah Mobile"
          className="fixed bottom-0 inset-x-0 z-40 min-h-[56px] pb-safe bg-surface border-t border-line grid grid-cols-4 px-2"
        >
          {[
            {
              title: 'Beranda',
              path: role === 'guru' ? '/guru' : '/siswa',
              icon: 'space_dashboard',
            },
            {
              title: 'Jadwal',
              path: role === 'guru' ? '/guru/jadwal' : '/siswa/jadwal',
              icon: 'calendar_month',
            },
            {
              title: role === 'guru' ? 'Pesan' : 'Chat',
              path: role === 'guru' ? '/guru/chat' : '/siswa/chat',
              icon: 'chat',
              badge: unreadChatCount,
            },
            {
              title: 'Notifikasi',
              path: '#notifications',
              icon: 'notifications',
              badge: unreadNotifCount,
              action: () => setNotificationOpen(true),
            },
          ].map((tab) => {
            const isActive =
              tab.path !== '#notifications' &&
              (tab.path === '/siswa' || tab.path === '/guru'
                ? location.pathname === tab.path
                : location.pathname.startsWith(tab.path));
            return (
              <button
                key={tab.path}
                type="button"
                onClick={() => {
                  if (tab.action) tab.action();
                  else navigate(tab.path);
                }}
                className={`relative min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-xs transition-colors cursor-pointer ${
                  isActive ? 'text-primary font-semibold' : 'text-ink-subtle font-medium hover:text-ink'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId={`mobile-tab-indicator-${role}`}
                    className="absolute top-0 inset-x-4 h-0.5 bg-primary rounded-full"
                    transition={{ duration: reduced ? 0.01 : 0.18, ease: [0.22, 1, 0.36, 1] }}
                  />
                )}
                <span className="material-symbols-outlined text-[24px]">{tab.icon}</span>
                <span>{tab.title}</span>
                {tab.badge && tab.badge > 0 ? (
                  <span className="absolute top-1.5 right-1/4 min-w-[18px] h-4 px-1 rounded-full bg-primary text-white text-xs font-semibold flex items-center justify-center leading-none">
                    {tab.badge > 9 ? '9+' : tab.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      )}

      <BottomSheet isOpen={profileSheetOpen} onClose={() => setProfileSheetOpen(false)} title="Profil Pengguna">
        <div className="space-y-3">
          <div className="flex items-center gap-3 p-4 rounded-xl bg-canvas border border-line">
            <Avatar name={user?.name || 'User'} size="md" />
            <div className="min-w-0">
              <h4 className="font-semibold text-sm text-ink truncate">{user?.name}</h4>
              <p className="text-xs text-ink-muted truncate">{user?.email}</p>
              <span className="inline-block mt-1 text-xs font-medium text-primary">
                {role === 'guru'
                  ? 'Pengajar HSK'
                  : currentStudent?.hskLevel
                  ? `Siswa ${currentStudent.hskLevel}`
                  : 'Siswa'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setProfileSheetOpen(false);
              navigate(role === 'guru' ? '/guru/pengaturan' : '/siswa/pengaturan');
            }}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-canvas hover:bg-primary-soft border border-line text-xs font-medium text-ink flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px] text-primary">settings</span>
            <span>Pengaturan Akun &amp; Preferensi</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setProfileSheetOpen(false);
              navigate('/bantuan');
            }}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-canvas hover:bg-primary-soft border border-line text-xs font-medium text-ink flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px] text-primary">help</span>
            <span>Pusat Bantuan &amp; Masukan</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setProfileSheetOpen(false);
              handleLogout();
            }}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-danger-soft hover:bg-danger-border/40 border border-danger-border text-xs font-medium text-danger flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">logout</span>
            <span>Keluar Akun</span>
          </button>
        </div>
      </BottomSheet>

      <NotificationCenterModal
        isOpen={notificationOpen}
        notifications={userNotifications}
        userEmail={userEmail}
        userId={userId}
        onClose={() => setNotificationOpen(false)}
      />

      <CommandPalette
        isOpen={cmdOpen}
        role={role}
        userEmail={userEmail}
        onClose={() => setCmdOpen(false)}
      />

      <OnboardingOverlay
        isOpen={onboardingOpen}
        role={role}
        onFinish={() => {
          markOnboardingSeen(role, userKey);
          setOnboardingOpen(false);
        }}
      />

      <ToastContainer />
    </div>
  );
};
