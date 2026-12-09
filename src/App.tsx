import React, { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Layout } from './components/Layout';
import { StudentLayout } from './components/StudentLayout';
import { TeacherLayout } from './components/TeacherLayout';
import {
  LoadingScreen,
  NetworkStatusGuard,
  AppErrorBoundary,
  NotFoundScreen,
  PortalNotFoundScreen,
} from './components/SystemScreens';
import { OverflowDebugOverlay } from './components/dev/OverflowDebugOverlay';
import { SyncDebugPanel } from './components/dev/SyncDebugPanel';
import { AiDebugOverlay } from './components/ai/AiDebugOverlay';
import { PwaUpdatePrompt } from './components/PwaUpdatePrompt';
import { flushWaitlistOutbox } from './lib/waitlistOutbox';
import { lazyWithRetry } from './lib/lazyWithRetry';

// Lazy-loaded Public Screens
const HomeScreen = lazyWithRetry(() => import('./screens/HomeScreen').then((m) => ({ default: m.HomeScreen })));
const LoginScreen = lazyWithRetry(() => import('./screens/LoginScreen').then((m) => ({ default: m.LoginScreen })));
const SignupScreen = lazyWithRetry(() => import('./screens/SignupScreen').then((m) => ({ default: m.SignupScreen })));
const AuthCallbackScreen = lazyWithRetry(() => import('./screens/AuthCallbackScreen').then((m) => ({ default: m.AuthCallbackScreen })));
const AuthResetScreen = lazyWithRetry(() => import('./screens/AuthResetScreen').then((m) => ({ default: m.AuthResetScreen })));
const DaftarPengajarScreen = lazyWithRetry(() => import('./screens/DaftarPengajarScreen').then((m) => ({ default: m.DaftarPengajarScreen })));
const VerifikasiSertifikatScreen = lazyWithRetry(() =>
  import('./screens/VerifikasiSertifikatScreen').then((m) => ({ default: m.VerifikasiSertifikatScreen }))
);
const BantuanScreen = lazyWithRetry(() => import('./screens/BantuanScreen').then((m) => ({ default: m.BantuanScreen })));
const DevUiScreen = lazyWithRetry(() => import('./screens/DevUiScreen').then((m) => ({ default: m.DevUiScreen })));

// Lazy-loaded Siswa Screens
const SiswaDashboardScreen = lazyWithRetry(() =>
  import('./screens/SiswaDashboardScreen').then((m) => ({ default: m.SiswaDashboardScreen }))
);
const SiswaKelasScreen = lazyWithRetry(() =>
  import('./screens/SiswaKelasScreen').then((m) => ({ default: m.SiswaKelasScreen }))
);
const SiswaJadwalScreen = lazyWithRetry(() =>
  import('./screens/SiswaJadwalScreen').then((m) => ({ default: m.SiswaJadwalScreen }))
);
const SiswaCatatanScreen = lazyWithRetry(() =>
  import('./screens/SiswaCatatanScreen').then((m) => ({ default: m.SiswaCatatanScreen }))
);
const SiswaMateriScreen = lazyWithRetry(() =>
  import('./screens/SiswaMateriScreen').then((m) => ({ default: m.SiswaMateriScreen }))
);
const SiswaLatihanScreen = lazyWithRetry(() =>
  import('./screens/SiswaLatihanScreen').then((m) => ({ default: m.SiswaLatihanScreen }))
);
const SiswaProgresScreen = lazyWithRetry(() =>
  import('./screens/SiswaProgresScreen').then((m) => ({ default: m.SiswaProgresScreen }))
);
const SiswaFlashcardScreen = lazyWithRetry(() =>
  import('./screens/SiswaFlashcardScreen').then((m) => ({ default: m.SiswaFlashcardScreen }))
);
const SiswaSertifikatScreen = lazyWithRetry(() =>
  import('./screens/SiswaSertifikatScreen').then((m) => ({ default: m.SiswaSertifikatScreen }))
);
const SiswaPengaturanScreen = lazyWithRetry(() =>
  import('./screens/SiswaPengaturanScreen').then((m) => ({ default: m.SiswaPengaturanScreen }))
);
const SiswaUjianScreen = lazyWithRetry(() =>
  import('./screens/SiswaUjianScreen').then((m) => ({ default: m.SiswaUjianScreen }))
);
const SiswaRuangKelasScreen = lazyWithRetry(() =>
  import('./screens/SiswaRuangKelasScreen').then((m) => ({ default: m.SiswaRuangKelasScreen }))
);
const SiswaChatScreen = lazyWithRetry(() =>
  import('./screens/SiswaChatScreen').then((m) => ({ default: m.SiswaChatScreen }))
);
const SiswaLiveScreen = lazyWithRetry(() =>
  import('./screens/SiswaLiveScreen').then((m) => ({ default: m.SiswaLiveScreen }))
);
const SiswaSpeakingCoachScreen = lazyWithRetry(() =>
  import('./screens/SiswaSpeakingCoachScreen').then((m) => ({ default: m.SiswaSpeakingCoachScreen }))
);
const SiswaFotoKataScreen = lazyWithRetry(() =>
  import('./screens/SiswaFotoKataScreen').then((m) => ({ default: m.SiswaFotoKataScreen }))
);
const SiswaTutorScreen = lazyWithRetry(() =>
  import('./screens/SiswaTutorScreen').then((m) => ({ default: m.SiswaTutorScreen }))
);

// Lazy-loaded Guru Screens
const GuruDashboardScreen = lazyWithRetry(() =>
  import('./screens/GuruDashboardScreen').then((m) => ({ default: m.GuruDashboardScreen }))
);
const GuruKelasScreen = lazyWithRetry(() =>
  import('./screens/GuruKelasScreen').then((m) => ({ default: m.GuruKelasScreen }))
);
const GuruMateriScreen = lazyWithRetry(() =>
  import('./screens/GuruMateriScreen').then((m) => ({ default: m.GuruMateriScreen }))
);
const GuruFormMateriScreen = lazyWithRetry(() =>
  import('./screens/GuruFormMateriScreen').then((m) => ({ default: m.GuruFormMateriScreen }))
);
const GuruFormQuizScreen = lazyWithRetry(() =>
  import('./screens/GuruFormQuizScreen').then((m) => ({ default: m.GuruFormQuizScreen }))
);
const GuruLatihanScreen = lazyWithRetry(() =>
  import('./screens/GuruLatihanScreen').then((m) => ({ default: m.GuruLatihanScreen }))
);
const GuruJadwalScreen = lazyWithRetry(() =>
  import('./screens/GuruJadwalScreen').then((m) => ({ default: m.GuruJadwalScreen }))
);
const GuruPenilaianScreen = lazyWithRetry(() =>
  import('./screens/GuruPenilaianScreen').then((m) => ({ default: m.GuruPenilaianScreen }))
);
const GuruNilaiScreen = lazyWithRetry(() =>
  import('./screens/GuruNilaiScreen').then((m) => ({ default: m.GuruNilaiScreen }))
);
const GuruCatatanScreen = lazyWithRetry(() =>
  import('./screens/GuruCatatanScreen').then((m) => ({ default: m.GuruCatatanScreen }))
);
const GuruPengumumanScreen = lazyWithRetry(() =>
  import('./screens/GuruPengumumanScreen').then((m) => ({ default: m.GuruPengumumanScreen }))
);
const GuruProfilScreen = lazyWithRetry(() =>
  import('./screens/GuruProfilScreen').then((m) => ({ default: m.GuruProfilScreen }))
);
const GuruPengaturanScreen = lazyWithRetry(() =>
  import('./screens/GuruPengaturanScreen').then((m) => ({ default: m.GuruPengaturanScreen }))
);
const GuruRuangKelasScreen = lazyWithRetry(() =>
  import('./screens/GuruRuangKelasScreen').then((m) => ({ default: m.GuruRuangKelasScreen }))
);
const GuruChatScreen = lazyWithRetry(() =>
  import('./screens/GuruChatScreen').then((m) => ({ default: m.GuruChatScreen }))
);
const GuruAiScreen = lazyWithRetry(() =>
  import('./screens/GuruAiScreen').then((m) => ({ default: m.GuruAiScreen }))
);
const GuruLiveScreen = lazyWithRetry(() =>
  import('./screens/GuruLiveScreen').then((m) => ({ default: m.GuruLiveScreen }))
);
const GuruLivePresenterScreen = lazyWithRetry(() =>
  import('./screens/GuruLivePresenterScreen').then((m) => ({ default: m.GuruLivePresenterScreen }))
);
const GuruAsistenChatScreen = lazyWithRetry(() =>
  import('./screens/GuruAsistenChatScreen').then((m) => ({ default: m.GuruAsistenChatScreen }))
);
const GuruWaitlistScreen = lazyWithRetry(() =>
  import('./screens/GuruWaitlistScreen').then((m) => ({ default: m.GuruWaitlistScreen }))
);

const RoleAwareHelpLayout: React.FC = () => {
  const { user } = useAuth();
  if (user?.role === 'guru') return <TeacherLayout />;
  if (user?.role === 'siswa') return <StudentLayout />;
  return <Layout />;
};

export default function App() {
  React.useEffect(() => {
    const timer = setTimeout(() => {
      import('./store/aiConsentStore').then((m) => m.purgeExpiredSpeakingData()).catch(() => {});
      void flushWaitlistOutbox();
    }, 1500);
    const onOnline = () => {
      void flushWaitlistOutbox();
    };
    window.addEventListener('online', onOnline);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  return (
    <AppErrorBoundary>
      <NetworkStatusGuard>
        <BrowserRouter>
          <AuthProvider>
            <Suspense fallback={<LoadingScreen />}>
              <Routes>
                {/* PUBLIC LANDING */}
                <Route element={<Layout />}>
                  <Route path="/" element={<HomeScreen />} />
                </Route>

                {/* Role-aware Help Center */}
                <Route element={<RoleAwareHelpLayout />}>
                  <Route path="/bantuan" element={<BantuanScreen />} />
                </Route>

                {import.meta.env.DEV && <Route path="/dev/ui" element={<DevUiScreen />} />}

                {/* Public Certificate Verification */}
                <Route path="/verifikasi/:serial" element={<VerifikasiSertifikatScreen />} />

                {/* Public Auth & Live Join Routes */}
                <Route path="/login" element={<LoginScreen />} />
                <Route path="/daftar" element={<SignupScreen />} />
                <Route path="/signup" element={<Navigate to="/daftar" replace />} />
                <Route path="/auth/callback" element={<AuthCallbackScreen />} />
                <Route path="/auth/reset" element={<AuthResetScreen />} />
                <Route path="/daftar-pengajar" element={<DaftarPengajarScreen />} />
                <Route path="/join/:code" element={<SiswaLiveScreen />} />

                {/* Public legacy section redirects */}
                <Route path="/program" element={<Navigate to="/#program" replace />} />
                <Route path="/latihan" element={<Navigate to="/#latihan" replace />} />
                <Route path="/tentang" element={<Navigate to="/#tentang" replace />} />
                <Route path="/waitlist" element={<Navigate to="/#waitlist" replace />} />
                <Route path="/faq" element={<Navigate to="/#faq" replace />} />

                {/* SISWA PROTECTED ROUTES */}
                <Route element={<ProtectedRoute requiredRole="siswa" />}>
                  <Route path="/siswa/ujian/:quizId" element={<SiswaUjianScreen />} />
                  <Route path="/siswa/ujian" element={<Navigate to="/siswa/latihan" replace />} />

                  <Route element={<StudentLayout />}>
                    <Route path="/siswa" element={<SiswaDashboardScreen />} />
                    <Route path="/siswa/kelas" element={<SiswaKelasScreen />} />
                    <Route path="/siswa/jadwal" element={<SiswaJadwalScreen />} />
                    <Route path="/siswa/catatan" element={<SiswaCatatanScreen />} />
                    <Route path="/siswa/materi" element={<SiswaMateriScreen />} />
                    <Route path="/siswa/latihan" element={<SiswaLatihanScreen />} />
                    <Route path="/siswa/progres" element={<SiswaProgresScreen />} />
                    <Route path="/siswa/flashcard" element={<SiswaFlashcardScreen />} />
                    <Route path="/siswa/sertifikat" element={<SiswaSertifikatScreen />} />
                    <Route path="/siswa/pengaturan" element={<SiswaPengaturanScreen />} />
                    <Route path="/siswa/ruang/:agendaId" element={<SiswaRuangKelasScreen />} />
                    <Route path="/siswa/chat" element={<SiswaChatScreen />} />
                    <Route path="/siswa/live" element={<SiswaLiveScreen />} />
                    <Route path="/siswa/live/:code" element={<SiswaLiveScreen />} />
                    <Route path="/siswa/latihan/ucapan" element={<SiswaSpeakingCoachScreen />} />
                    <Route path="/siswa/fotokata" element={<SiswaFotoKataScreen />} />
                    <Route path="/siswa/foto" element={<Navigate to="/siswa/fotokata" replace />} />
                    <Route path="/siswa/xiaobao" element={<SiswaTutorScreen />} />
                    <Route path="/siswa/xiaobao/:sessionId" element={<SiswaTutorScreen />} />
                    <Route path="*" element={<PortalNotFoundScreen role="siswa" />} />
                  </Route>
                </Route>

                {/* GURU PROTECTED ROUTES */}
                <Route element={<ProtectedRoute requiredRole="guru" />}>
                  <Route path="/guru/live/:sessionId/presenter" element={<GuruLivePresenterScreen />} />
                  <Route element={<TeacherLayout />}>
                    <Route path="/guru" element={<GuruDashboardScreen />} />
                    <Route path="/guru/kelas" element={<GuruKelasScreen />} />
                    <Route path="/guru/materi" element={<GuruMateriScreen />} />
                    <Route path="/guru/materi/baru" element={<GuruFormMateriScreen />} />
                    <Route path="/guru/materi/:id/edit" element={<GuruFormMateriScreen />} />
                    <Route path="/guru/latihan" element={<GuruLatihanScreen />} />
                    <Route path="/guru/latihan/baru" element={<GuruFormQuizScreen />} />
                    <Route path="/guru/latihan/:id" element={<GuruFormQuizScreen />} />
                    <Route path="/guru/jadwal" element={<GuruJadwalScreen />} />
                    <Route path="/guru/penilaian" element={<GuruPenilaianScreen />} />
                    <Route path="/guru/nilai" element={<GuruNilaiScreen />} />
                    <Route path="/guru/catatan" element={<GuruCatatanScreen />} />
                    <Route path="/guru/pengumuman" element={<GuruPengumumanScreen />} />
                    <Route path="/guru/profil" element={<GuruProfilScreen />} />
                    <Route path="/guru/pengaturan" element={<GuruPengaturanScreen />} />
                    <Route path="/guru/ruang/:agendaId" element={<GuruRuangKelasScreen />} />
                    <Route path="/guru/chat" element={<GuruChatScreen />} />
                    <Route path="/guru/chat/:studentId" element={<GuruChatScreen />} />
                    <Route path="/guru/ai" element={<GuruAiScreen />} />
                    <Route path="/guru/ai/pelajaran/:id" element={<GuruAiScreen />} />
                    <Route path="/guru/ai/soal" element={<GuruAiScreen />} />
                    <Route path="/guru/ai/riwayat" element={<GuruAiScreen />} />
                    <Route path="/guru/live" element={<GuruLiveScreen />} />
                    <Route path="/guru/live/:sessionId" element={<GuruLiveScreen />} />
                    <Route path="/guru/asisten" element={<GuruAsistenChatScreen />} />
                    <Route path="/guru/asisten/:sessionId" element={<GuruAsistenChatScreen />} />
                    <Route path="/guru/waitlist" element={<GuruWaitlistScreen />} />
                    <Route path="*" element={<PortalNotFoundScreen role="guru" />} />
                  </Route>
                </Route>

                {/* Fallback 404 */}
                <Route path="*" element={<NotFoundScreen />} />
              </Routes>
            </Suspense>
            <OverflowDebugOverlay />
            <SyncDebugPanel />
            <AiDebugOverlay />
            <PwaUpdatePrompt />
          </AuthProvider>
        </BrowserRouter>
      </NetworkStatusGuard>
    </AppErrorBoundary>
  );
}
