import React, { useState } from 'react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Checkbox,
  Chip,
  Divider,
  EmptyState,
  FormField,
  IconButton,
  Input,
  ListRow,
  PageHeader,
  Section,
  SegmentedControl,
  Select,
  Sheet,
  Skeleton,
  Stat,
  Switch,
  Tabs,
  Textarea,
  Toolbar,
} from '../components/ui';
import { SectionList, ScrollChips } from '../components/mobile/ActionBars';
import { BRAND } from '../config/brand';

export const DevUiScreen: React.FC = () => {
  const [tab, setTab] = useState<'tokens' | 'components'>('tokens');
  const [seg, setSeg] = useState<'desktop' | 'mobile'>('desktop');
  const [chipVal, setChipVal] = useState('all');
  const [switchOn, setSwitchOn] = useState(true);
  const [checked, setChecked] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const tokens = [
    { name: 'primary', cls: 'bg-primary text-white' },
    { name: 'primary-dark', cls: 'bg-primary-dark text-white' },
    { name: 'primary-soft', cls: 'bg-primary-soft text-primary-dark border border-primary-border' },
    { name: 'success', cls: 'bg-success text-white' },
    { name: 'warning', cls: 'bg-warning text-white' },
    { name: 'danger', cls: 'bg-danger text-white' },
    { name: 'canvas', cls: 'bg-canvas text-ink border border-line' },
    { name: 'surface', cls: 'bg-surface text-ink border border-line' },
    { name: 'ink', cls: 'bg-ink text-white' },
    { name: 'ink-muted', cls: 'bg-ink-muted text-white' },
  ];

  return (
    <div className="min-h-dvh bg-canvas text-ink p-4 sm:p-8 space-y-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <PageHeader
          title="Hanly Calm UI Kit"
          subtitle="Dokumentasi token, skala tipografi (400/500/600), dan komponen antarmuka."
          actions={
            <SegmentedControl
              items={[
                { id: 'desktop', label: 'Lebar Penuh' },
                { id: 'mobile', label: 'Pratinjau Mobile (390px)' },
              ]}
              value={seg}
              onChange={setSeg}
            />
          }
        />

        <Tabs
          items={[
            { id: 'tokens', label: 'Token & Tipografi' },
            { id: 'components', label: 'Komponen Kit' },
          ]}
          value={tab}
          onChange={setTab}
        />

        <div className={seg === 'mobile' ? 'max-w-[390px] mx-auto border border-line-strong rounded-sheet bg-canvas p-4 space-y-5' : 'space-y-6'}>
          {tab === 'tokens' ? (
            <>
              <Section title="Palet Warna Semantik">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {tokens.map((t) => (
                    <div key={t.name} className={`rounded-xl p-3 text-xs font-medium ${t.cls}`}>
                      {t.name}
                    </div>
                  ))}
                </div>
              </Section>

              <Section title="Skala Tipografi">
                <Card className="space-y-3">
                  <p className="text-[22px] font-semibold">Judul Halaman Desktop (22px · 600)</p>
                  <p className="text-[20px] font-semibold">Judul Halaman Mobile (20px · 600)</p>
                  <p className="text-base font-semibold">Judul Bagian (16px · 600)</p>
                  <p className="text-sm font-normal">Teks Utama / Body (14px · 400)</p>
                  <p className="text-xs text-ink-muted">Teks Sekunder &amp; Caption (12px · 400)</p>
                  <p className="font-chinese text-lg text-primary">{BRAND.zh} · Noto Serif SC</p>
                </Card>
              </Section>
            </>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Stat label="Skor Rata-rata" value="88%" accent="primary" />
                <Stat label="Kehadiran" value="94%" accent="success" />
                <Stat label="Kuis Aktif" value={4} />
                <Stat label="Perlu Dinilai" value={2} accent="warning" />
              </div>

              <Toolbar
                search={<Input icon="search" placeholder="Cari komponen..." />}
                actions={
                  <Button variant="primary" size="md" onClick={() => setSheetOpen(true)}>
                    Buka Sheet
                  </Button>
                }
              />

              <ScrollChips
                items={[
                  { id: 'all', label: 'Semua', count: 12 },
                  { id: 'hsk3', label: 'HSK 3', count: 4 },
                  { id: 'hsk4', label: 'HSK 4', count: 8 },
                ]}
                value={chipVal}
                onChange={setChipVal}
              />

              <Card className="flex flex-wrap items-center gap-2">
                <Button variant="primary">Utama</Button>
                <Button variant="secondary">Sekunder</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="danger">Hapus</Button>
                <IconButton icon="notifications" label="Notifikasi" badge={3} />
                <Badge tone="primary" dot>Aktif</Badge>
                <Badge tone="success">Lulus</Badge>
                <Chip selected>Terpilih</Chip>
              </Card>

              <SectionList title="Daftar Baris (ListRow)">
                <ListRow
                  leading={<Avatar name="Rina Wijaya" size="sm" />}
                  title="Rina Wijaya"
                  subtitle="HSK4-A · Universitas Indonesia"
                  trailing={<Badge tone="success">Hadir</Badge>}
                  onClick={() => {}}
                />
                <ListRow
                  leading={<Avatar name="Hendra Pratama" size="sm" variant="neutral" />}
                  title="Hendra Pratama"
                  subtitle="HSK4-A · BINUS University"
                  trailing={<span className="material-symbols-outlined text-ink-subtle">chevron_right</span>}
                  onClick={() => {}}
                />
              </SectionList>

              <Card className="space-y-3">
                <FormField label="Nama Lengkap" hint="Gunakan nama lengkap asli" required>
                  <Input placeholder="Contoh: Rina Wijaya" />
                </FormField>
                <FormField label="Level HSK">
                  <Select defaultValue="HSK 4">
                    <option value="HSK 3">HSK 3</option>
                    <option value="HSK 4">HSK 4</option>
                  </Select>
                </FormField>
                <FormField label="Catatan">
                  <Textarea rows={2} placeholder="Tulis catatan singkat..." />
                </FormField>
                <Divider />
                <Switch checked={switchOn} onChange={setSwitchOn} label="Aktifkan notifikasi jadwal" />
                <Checkbox checked={checked} onChange={setChecked} label="Tampilkan pinyin pada soal" />
              </Card>

              <EmptyState
                icon="auto_stories"
                title="Belum ada item"
                description="Konten akan muncul setelah pengajar menerbitkan materi."
              />

              <Skeleton className="h-12 w-full" />
            </div>
          )}
        </div>
      </div>

      <Sheet
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Contoh Sheet Responsif"
        subtitle="Bottom sheet di mobile, modal terpusat di desktop"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSheetOpen(false)}>Tutup</Button>
            <Button variant="primary" onClick={() => setSheetOpen(false)}>Simpan</Button>
          </>
        }
      >
        <p className="text-sm text-ink-muted">
          Komponen Sheet memakai createPortal, rounded-sheet (16px), dan shadow-float.
        </p>
      </Sheet>
    </div>
  );
};
