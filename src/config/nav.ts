export interface NavItem {
  title: string;
  path: string;
  icon: string;
  badge?: string;
}

export interface NavSection {
  sectionTitle: string;
  items: NavItem[];
}

export const STUDENT_NAV: NavSection[] = [
  {
    sectionTitle: 'Utama',
    items: [
      { title: 'Dashboard', path: '/siswa', icon: 'space_dashboard' },
      { title: 'Kelas Saya', path: '/siswa/kelas', icon: 'menu_book' },
      { title: 'Jadwal & Kalender', path: '/siswa/jadwal', icon: 'calendar_month' },
      { title: 'Chat Laoshi', path: '/siswa/chat', icon: 'chat' },
      { title: 'Catatan Saya', path: '/siswa/catatan', icon: 'edit_note' },
    ],
  },
  {
    sectionTitle: 'Akademik',
    items: [
      { title: 'Progres Belajar', path: '/siswa/progres', icon: 'monitoring' },
      { title: 'Materi Lengkap', path: '/siswa/materi', icon: 'auto_stories' },
      { title: 'Latihan & Hasil Kuis', path: '/siswa/latihan', icon: 'assignment' },
      { title: 'Flashcard Kosakata', path: '/siswa/flashcard', icon: 'style' },
      { title: 'Sertifikat Saya', path: '/siswa/sertifikat', icon: 'workspace_premium' },
    ],
  },
  {
    sectionTitle: 'Belajar Interaktif',
    items: [
      { title: 'Kuis Live', path: '/siswa/live', icon: 'bolt' },
      { title: 'Speaking Coach (AI)', path: '/siswa/latihan/ucapan', icon: 'mic' },
      { title: 'Foto Kata (AI)', path: '/siswa/fotokata', icon: 'photo_camera' },
      { title: 'Tutor Xiao Bao (AI)', path: '/siswa/xiaobao', icon: 'forum' },
    ],
  },
  {
    sectionTitle: 'Pengaturan',
    items: [
      { title: 'Pengaturan Akun', path: '/siswa/pengaturan', icon: 'settings' },
      { title: 'Pusat Bantuan', path: '/bantuan', icon: 'help' },
    ],
  },
];

export const TEACHER_NAV: NavSection[] = [
  {
    sectionTitle: 'Utama',
    items: [
      { title: 'Dashboard Guru', path: '/guru', icon: 'space_dashboard' },
      { title: 'Pesan', path: '/guru/chat', icon: 'chat' },
    ],
  },
  {
    sectionTitle: 'Manajemen Kelas',
    items: [
      { title: 'Kelas Binaan', path: '/guru/kelas', icon: 'groups' },
      { title: 'Nilai & Kehadiran', path: '/guru/nilai', icon: 'grading' },
      { title: 'Materi & Catatan', path: '/guru/materi', icon: 'library_books' },
      { title: 'Latihan & PR', path: '/guru/latihan', icon: 'task' },
      { title: 'Jadwal Mengajar', path: '/guru/jadwal', icon: 'calendar_today' },
      { title: 'Asisten AI', path: '/guru/ai', icon: 'auto_awesome' },
      { title: 'Chat Asisten Guru', path: '/guru/asisten', icon: 'forum' },
    ],
  },
  {
    sectionTitle: 'Kelas Interaktif',
    items: [
      { title: 'Kuis Live', path: '/guru/live', icon: 'bolt' },
    ],
  },
  {
    sectionTitle: 'Evaluasi Siswa',
    items: [
      { title: 'Penilaian Siswa', path: '/guru/penilaian', icon: 'fact_check' },
      { title: 'Catatan Siswa', path: '/guru/catatan', icon: 'rate_review' },
      { title: 'Pengumuman & Notifikasi', path: '/guru/pengumuman', icon: 'campaign' },
    ],
  },
  {
    sectionTitle: 'Akun',
    items: [
      { title: 'Waitlist Rilis', path: '/guru/waitlist', icon: 'how_to_reg' },
      { title: 'Profil Guru', path: '/guru/profil', icon: 'person' },
      { title: 'Pengaturan', path: '/guru/pengaturan', icon: 'settings' },
      { title: 'Pusat Bantuan', path: '/bantuan', icon: 'help' },
    ],
  },
];

export interface MobileShortcut {
  title: string;
  path: string;
  icon: string;
  isMore?: boolean;
}

export const STUDENT_SHORTCUTS: MobileShortcut[] = [
  { title: 'Kelas Saya', path: '/siswa/kelas', icon: 'menu_book' },
  { title: 'Jadwal', path: '/siswa/jadwal', icon: 'calendar_month' },
  { title: 'Materi', path: '/siswa/materi', icon: 'auto_stories' },
  { title: 'Latihan Kuis', path: '/siswa/latihan', icon: 'assignment' },
  { title: 'Flashcard', path: '/siswa/flashcard', icon: 'style' },
  { title: 'Progres', path: '/siswa/progres', icon: 'monitoring' },
  { title: 'Sertifikat', path: '/siswa/sertifikat', icon: 'workspace_premium' },
  { title: 'Lainnya', path: '#more', icon: 'grid_view', isMore: true },
];

export const TEACHER_SHORTCUTS: MobileShortcut[] = [
  { title: 'Kelas Binaan', path: '/guru/kelas', icon: 'groups' },
  { title: 'Nilai & Absen', path: '/guru/nilai', icon: 'grading' },
  { title: 'Materi Modul', path: '/guru/materi', icon: 'library_books' },
  { title: 'Bank Kuis', path: '/guru/latihan', icon: 'task' },
  { title: 'Jadwal Mengajar', path: '/guru/jadwal', icon: 'calendar_today' },
  { title: 'Penilaian', path: '/guru/penilaian', icon: 'fact_check' },
  { title: 'Pengumuman', path: '/guru/pengumuman', icon: 'campaign' },
  { title: 'Lainnya', path: '#more', icon: 'grid_view', isMore: true },
];
