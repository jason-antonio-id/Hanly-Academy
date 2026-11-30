import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  ListRow,
  PageHeader,
  Select,
  Sheet,
  Skeleton,
  Stat,
} from '../components/ui';
import { ConfirmModal } from '../components/ConfirmModal';
import { useIsMobile } from '../hooks/useIsMobile';
import { formatDateID, toLocalDateStr } from '../lib/date';
import { getAccessToken, isSupabaseConfigured, supabase } from '../lib/supabase/client';
import { showToast } from '../utils/toast';

export interface WaitlistRow {
  id: string;
  name: string;
  email: string;
  whatsapp: string;
  university: string;
  hsk_level: string;
  consent: boolean;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  ref: string | null;
  created_at: string;
}

function formatHskBadge(level: string): string {
  if (!level || level === '0') return 'Pemula 0';
  return level.startsWith('HSK') ? level : `HSK ${level}`;
}

function escapeCsvCell(val: string | number | boolean | null | undefined): string {
  const s = String(val ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

export const GuruWaitlistScreen: React.FC = () => {
  const isMobile = useIsMobile();
  const [rows, setRows] = useState<WaitlistRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [search, setSearch] = useState('');
  const [univFilter, setUnivFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [selectedRow, setSelectedRow] = useState<WaitlistRow | null>(null);
  const [confirmDeleteRow, setConfirmDeleteRow] = useState<WaitlistRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadWaitlist = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const token = await getAccessToken();
      if (token) {
        const res = await fetch('/api/waitlist', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const json = (await res.json()) as { ok?: boolean; items?: WaitlistRow[]; error?: string };
          if (json.ok && Array.isArray(json.items)) {
            setRows(json.items);
            setLoading(false);
            return;
          }
        }
      }

      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase
          .from('waitlist')
          .select(
            'id, name, email, whatsapp, university, hsk_level, consent, utm_source, utm_medium, utm_campaign, ref, created_at'
          )
          .order('created_at', { ascending: false })
          .limit(500);
        if (error) throw new Error(error.message);
        setRows((data || []) as WaitlistRow[]);
      } else {
        setRows([]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat daftar waitlist.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWaitlist();
  }, [loadWaitlist]);

  const universityOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      if (r.university) counts.set(r.university, (counts.get(r.university) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [rows]);

  const levelOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.hsk_level) set.add(r.hsk_level);
    }
    return [...set].sort();
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (univFilter !== 'ALL' && r.university !== univFilter) return false;
      if (levelFilter !== 'ALL' && r.hsk_level !== levelFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.university.toLowerCase().includes(q) ||
        (r.whatsapp || '').toLowerCase().includes(q)
      );
    });
  }, [rows, search, univFilter, levelFilter]);

  const stats = useMemo(() => {
    const today = toLocalDateStr(new Date());
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    const sevenStr = toLocalDateStr(sevenDaysAgo);

    const dailyMap = new Map<string, number>();
    let todayCount = 0;
    let last7Count = 0;

    for (const r of rows) {
      const localDay = toLocalDateStr(new Date(r.created_at));
      dailyMap.set(localDay, (dailyMap.get(localDay) || 0) + 1);
      if (localDay === today) todayCount += 1;
      if (localDay >= sevenStr) last7Count += 1;
    }

    const topUniv = universityOptions[0];
    return {
      total: rows.length,
      todayCount,
      last7Count,
      uniqueDays: dailyMap.size,
      topUnivLabel: topUniv ? `${topUniv.name} (${topUniv.count})` : 'Belum ada data',
    };
  }, [rows, universityOptions]);

  const handleExportCsv = () => {
    if (filteredRows.length === 0) {
      showToast('Tidak ada data waitlist untuk diekspor.');
      return;
    }
    const headers = [
      'ID',
      'Nama',
      'Email',
      'WhatsApp',
      'Universitas',
      'Level HSK',
      'UTM Source',
      'UTM Medium',
      'UTM Campaign',
      'Ref',
      'Tanggal Daftar',
    ];
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...filteredRows.map((r) =>
        [
          r.id,
          r.name,
          r.email,
          r.whatsapp,
          r.university,
          formatHskBadge(r.hsk_level),
          r.utm_source || '',
          r.utm_medium || '',
          r.utm_campaign || '',
          r.ref || '',
          toLocalDateStr(new Date(r.created_at)),
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `waitlist-hanly-${toLocalDateStr(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`${filteredRows.length} data waitlist diekspor ke CSV.`);
  };

  const handleDelete = async () => {
    if (!confirmDeleteRow) return;
    setDeleting(true);
    try {
      const token = await getAccessToken();
      let deletedViaApi = false;
      if (token) {
        const res = await fetch(`/api/waitlist?id=${encodeURIComponent(confirmDeleteRow.id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) deletedViaApi = true;
      }
      if (!deletedViaApi && isSupabaseConfigured && supabase) {
        const { error } = await supabase.from('waitlist').delete().eq('id', confirmDeleteRow.id);
        if (error) throw new Error(error.message);
      }
      setRows((prev) => prev.filter((r) => r.id !== confirmDeleteRow.id));
      if (selectedRow?.id === confirmDeleteRow.id) setSelectedRow(null);
      showToast(`Data waitlist ${confirmDeleteRow.email} berhasil dihapus.`);
      setConfirmDeleteRow(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus data waitlist.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-10">
      <PageHeader
        title="Daftar Waitlist Rilis"
        subtitle="Pantau pendaftar early access dari halaman utama, ekspor CSV, atau proses permintaan hapus data."
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" icon="refresh" onClick={() => void loadWaitlist()}>
              Muat Ulang
            </Button>
            <Button
              size="sm"
              icon="download"
              onClick={handleExportCsv}
              disabled={filteredRows.length === 0}
            >
              Ekspor CSV
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Total Pendaftar" value={stats.total} icon="how_to_reg" accent="primary" />
        <Stat
          label="7 Hari Terakhir"
          value={stats.last7Count}
          hint={`Hari ini: ${stats.todayCount} pendaftar`}
          icon="trending_up"
        />
        <Stat
          label="Hari Aktif"
          value={stats.uniqueDays}
          hint="Sebaran tanggal pendaftaran"
          icon="calendar_today"
        />
        <Stat
          label="Kampus Terbanyak"
          value={universityOptions[0]?.count ?? 0}
          hint={stats.topUnivLabel}
          icon="school"
        />
      </div>

      <Card padding="md" className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, email, kampus, atau WA..."
            aria-label="Cari pendaftar waitlist"
          />
          <Select
            value={univFilter}
            onChange={(e) => setUnivFilter(e.target.value)}
            aria-label="Filter universitas"
          >
            <option value="ALL">Semua Universitas ({universityOptions.length})</option>
            {universityOptions.map((u) => (
              <option key={u.name} value={u.name}>
                {u.name} ({u.count})
              </option>
            ))}
          </Select>
          <Select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            aria-label="Filter level HSK"
          >
            <option value="ALL">Semua Level HSK</option>
            {levelOptions.map((lvl) => (
              <option key={lvl} value={lvl}>
                {formatHskBadge(lvl)}
              </option>
            ))}
          </Select>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-danger-soft border border-danger-border text-xs text-danger">
            {errorMsg}
          </div>
        )}

        {loading ? (
          <div className="space-y-2.5">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : filteredRows.length === 0 ? (
          <EmptyState
            icon="how_to_reg"
            title={rows.length === 0 ? 'Belum ada pendaftar waitlist' : 'Tidak ada hasil yang cocok'}
            description={
              rows.length === 0
                ? 'Pendaftar dari formulir halaman utama akan tampil di sini setelah tersimpan di Supabase.'
                : 'Coba ubah kata kunci pencarian atau filter universitas dan level HSK.'
            }
          />
        ) : isMobile ? (
          <div className="divide-y divide-line border border-line rounded-xl overflow-hidden bg-surface">
            {filteredRows.map((row) => (
              <ListRow
                key={row.id}
                onClick={() => setSelectedRow(row)}
                title={row.name}
                subtitle={`${row.university} · ${row.email}`}
                meta={formatDateID(toLocalDateStr(new Date(row.created_at)))}
                trailing={<Badge tone="primary">{formatHskBadge(row.hsk_level)}</Badge>}
              />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto border border-line rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-canvas border-b border-line text-ink-muted">
                  <th className="py-2.5 px-3 font-semibold">Nama & Email</th>
                  <th className="py-2.5 px-3 font-semibold">Universitas / Institusi</th>
                  <th className="py-2.5 px-3 font-semibold">Level HSK</th>
                  <th className="py-2.5 px-3 font-semibold">WhatsApp</th>
                  <th className="py-2.5 px-3 font-semibold">Tanggal</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-surface">
                {filteredRows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => setSelectedRow(row)}
                    className="hover:bg-canvas transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-3">
                      <p className="font-semibold text-ink">{row.name}</p>
                      <p className="text-ink-muted">{row.email}</p>
                    </td>
                    <td className="py-3 px-3 text-ink">{row.university}</td>
                    <td className="py-3 px-3">
                      <Badge tone="primary">{formatHskBadge(row.hsk_level)}</Badge>
                    </td>
                    <td className="py-3 px-3 text-ink-muted tabular-nums">
                      {row.whatsapp || '-'}
                    </td>
                    <td className="py-3 px-3 text-ink-muted">
                      {formatDateID(toLocalDateStr(new Date(row.created_at)))}
                    </td>
                    <td className="py-3 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" variant="ghost" onClick={() => setSelectedRow(row)}>
                          Detail
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-danger"
                          onClick={() => setConfirmDeleteRow(row)}
                        >
                          Hapus
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Sheet
        isOpen={Boolean(selectedRow)}
        onClose={() => setSelectedRow(null)}
        title={selectedRow?.name || 'Detail Pendaftar'}
        subtitle={selectedRow?.email}
        footer={
          selectedRow ? (
            <>
              <Button
                variant="danger"
                size="sm"
                icon="delete"
                onClick={() => setConfirmDeleteRow(selectedRow)}
              >
                Hapus Data
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setSelectedRow(null)}>
                Tutup
              </Button>
            </>
          ) : undefined
        }
      >
        {selectedRow && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-canvas border border-line">
                <p className="text-ink-muted">Universitas / Institusi</p>
                <p className="font-semibold text-ink mt-0.5">{selectedRow.university}</p>
              </div>
              <div className="p-3 rounded-xl bg-canvas border border-line">
                <p className="text-ink-muted">Level HSK Saat Ini</p>
                <p className="font-semibold text-ink mt-0.5">
                  {formatHskBadge(selectedRow.hsk_level)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-canvas border border-line">
                <p className="text-ink-muted">Nomor WhatsApp</p>
                <p className="font-semibold text-ink mt-0.5 tabular-nums">
                  {selectedRow.whatsapp || 'Tidak diisi'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-canvas border border-line">
                <p className="text-ink-muted">Waktu Pendaftaran</p>
                <p className="font-semibold text-ink mt-0.5">
                  {formatDateID(toLocalDateStr(new Date(selectedRow.created_at)))}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-canvas border border-line space-y-1">
              <p className="font-semibold text-ink">Metadata Kampanye (UTM & Rujukan)</p>
              <p className="text-ink-muted">
                Source: {selectedRow.utm_source || '-'} · Medium: {selectedRow.utm_medium || '-'} ·
                Campaign: {selectedRow.utm_campaign || '-'} · Ref: {selectedRow.ref || '-'}
              </p>
            </div>
          </div>
        )}
      </Sheet>

      <ConfirmModal
        isOpen={Boolean(confirmDeleteRow)}
        title="Hapus Data Waitlist?"
        message={
          confirmDeleteRow
            ? `Data waitlist atas nama ${confirmDeleteRow.name} (${confirmDeleteRow.email}) akan dihapus permanen sesuai permintaan penghapusan data.`
            : ''
        }
        confirmLabel={deleting ? 'Menghapus...' : 'Ya, Hapus'}
        onCancel={() => setConfirmDeleteRow(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
};
