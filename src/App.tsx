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

// Lazy-loaded Public Screens
const HomeScreen = React.lazy(() => import('./screens/HomeScreen').then((m) => ({ default: m.HomeScreen })));
const LoginScreen = React.lazy(() => import('./screens/LoginScreen').then((m) => ({ default: m.LoginScreen })));
const SignupScreen = React.lazy(() => import('./screens/SignupScreen').then((m) => ({ default: m.SignupScreen })));
const AuthCallbackScreen = React.lazy(() => import('./screens/AuthCallbackScreen').then((m) => ({ default: m.AuthCallbackScreen })));
const AuthResetScreen = React.lazy(() => import('./screens/AuthResetScreen').then((m) => ({ default: m.AuthResetScreen })));
const DaftarPengajarScreen = React.lazy(() => import('./screens/DaftarPengajarScreen').then((m) => ({ default: m.DaftarPengajarScreen })));
const VerifikasiSertifikatScreen = React.lazy(() =>
  import('./screens/VerifikasiSertifikatScreen').then((m) => ({ default: m.VerifikasiSertifikatScreen }))
);
const BantuanScreen = React.lazy(() => import('./screens/BantuanScreen').then((m) => ({ default: m.BantuanScreen })));
const DevUiScreen = React.lazy(() => import('./screens/DevUiScreen').then((m) => ({ default: m.DevUiScreen })));

// Lazy-loaded Siswa Screens
const SiswaDashboardScreen = React.lazy(() =>
  import('./screens/SiswaDashboardScreen').then((m) => ({ default: m.SiswaDashboardScreen }))
);
const SiswaKelasScreen = React.lazy(() =>
  import('./screens/SiswaKelasScreen').then((m) => ({ default: m.SiswaKelasScreen }))
);
const SiswaJadwalScreen = React.lazy(() =>
  import('./screens/SiswaJadwalScreen').then((m) => ({ default: m.SiswaJadwalScreen }))
);
const SiswaCatatanScreen = React.lazy(() =>
  import('./screens/SiswaCatatanScreen').then((m) => ({ default: m.SiswaCatatanScreen }))
);
const SiswaMateriScreen = React.lazy(() =>
  import('./screens/SiswaMateriScreen').then((m) => ({ default: m.SiswaMateriScreen }))
);
const SiswaLatihanScreen = React.lazy(() =>
  import('./screens/SiswaLatihanScreen').then((m) => ({ default: m.SiswaLatihanScreen }))
);
const SiswaProgresScreen = React.lazy(() =>
  import('./screens/SiswaProgresScreen').then((m) => ({ default: m.SiswaProgresScreen }))
);
const SiswaFlashcardScreen = React.lazy(() =>
  import('./screens/SiswaFlashcardScreen').then((m) => ({ default: m.SiswaFlashcardScreen }))
);
const SiswaSertifikatScreen = React.lazy(() =>
  import('./screens/SiswaSertifikatScreen').then((m) => ({ default: m.SiswaSertifikatScreen }))
);
const SiswaPengaturanScreen = React.lazy(() =>
  import('./screens/SiswaPengaturanScreen').then((m) => ({ default: m.SiswaPengaturanScreen }))
);
const SiswaUjianScreen = React.lazy(() =>
  import('./screens/SiswaUjianScreen').then((m) => ({ default: m.SiswaUjianScreen }))
);
const SiswaRuangKelasScreen = React.lazy(() =>
  import('./screens/SiswaRuangKelasScreen').then((m) => ({ default: m.SiswaRuangKelasScreen }))
);
const SiswaChatScreen = React.lazy(() =>
  import('./screens/SiswaChatScreen').then((m) => ({ default: m.SiswaChatScreen }))
);
const SiswaLiveScreen = React.lazy(() =>
  import('./screens/SiswaLiveScreen').then((m) => ({ default: m.SiswaLiveScreen }))
);
const SiswaSpeakingCoachScreen = React.lazy(() =>
  import('./screens/SiswaSpeakingCoachScreen').then((m) => ({ default: m.SiswaSpeakingCoachScreen }))
);
const SiswaFotoKataScreen = React.lazy(() =>
  import('./screens/SiswaFotoKataScreen').then((m) => ({ default: m.SiswaFotoKataScreen }))
);
const SiswaTutorScreen = React.lazy(() =>
  import('./screens/SiswaTutorScreen').then((m) => ({ default: m.SiswaTutorScreen }))
);

// Lazy-loaded Guru Screens
const GuruDashboardScreen = React.lazy(() =>
  import('./screens/GuruDashboardScreen').then((m) => ({ default: m.GuruDashboardScreen }))
);
const GuruKelasScreen = React.lazy(() =>
  import('./screens/GuruKelasScreen').then((m) => ({ default: m.GuruKelasScreen }))
);
const GuruMateriScreen = React.lazy(() =>
  import('./screens/GuruMateriScreen').then((m) => ({ default: m.GuruMateriScreen }))
);
const GuruFormMateriScreen = React.lazy(() =>
  import('./screens/GuruFormMateriScreen').then((m) => ({ default: m.GuruFormMateriScreen }))
);
const GuruFormQuizScreen = React.lazy(() =>
  import('./screens/GuruFormQuizScreen').then((m) => ({ default: m.GuruFormQuizScreen }))
);
const GuruLatihanScreen = React.lazy(() =>
  import('./screens/GuruLatihanScreen').then((m) => ({ default: m.GuruLatihanScreen }))
);
const GuruJadwalScreen = React.lazy(() =>
  import('./screens/GuruJadwalScreen').then((m) => ({ default: m.GuruJadwalScreen }))
);
const GuruPenilaianScreen = React.lazy(() =>
  import('./screens/GuruPenilaianScreen').then((m) => ({ default: m.GuruPenilaianScreen }))
);
const GuruNilaiScreen = React.lazy(() =>
  import('./screens/GuruNilaiScreen').then((m) => ({ default: m.GuruNilaiScreen }))
);
const GuruCatatanScreen = React.lazy(() =>
  import('./screens/GuruCatatanScreen').then((m) => ({ default: m.GuruCatatanScreen }))
);
const GuruPengumumanScreen = React.lazy(() =>
  import('./screens/GuruPengumumanScreen').then((m) => ({ default: m.GuruPengumumanScreen }))
);
const GuruProfilScreen = React.lazy(() =>
  import('./screens/GuruProfilScreen').then((m) => ({ default: m.GuruProfilScreen }))
);
const GuruPengaturanScreen = React.lazy(() =>
  import('./screens/GuruPengaturanScreen').then((m) => ({ default: m.GuruPengaturanScreen }))
);
const GuruRuangKelasScreen = React.lazy(() =>
  import('./screens/GuruRuangKelasScreen').then((m) => ({ default: m.GuruRuangKelasScreen }))
);
const GuruChatScreen = React.lazy(() =>
  import('./screens/GuruChatScreen').then((m) => ({ default: m.GuruChatScreen }))
);
const GuruAiScreen = React.lazy(() =>
  import('./screens/GuruAiScreen').then((m) => ({ default: m.GuruAiScreen }))
);
const GuruLiveScreen = React.lazy(() =>
  import('./screens/GuruLiveScreen').then((m) => ({ default: m.GuruLiveScreen }))
);
const GuruLivePresenterScreen = React.lazy(() =>
  import('./screens/GuruLivePresenterScreen').then((m) => ({ default: m.GuruLivePresenterScreen }))
);
const GuruAsistenChatScreen = React.lazy(() =>
  import('./screens/GuruAsistenChatScreen').then((m) => ({ default: m.GuruAsistenChatScreen }))
);
const GuruWaitlistScreen = React.lazy(() =>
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
