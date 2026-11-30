import React, { useMemo, useState } from 'react';
import { dbActions, FlashcardEntity, FlashcardType, getFlashcardType } from '../../store/db';
import { todayStr } from '../../lib/date';
import { showToast } from '../../utils/toast';
import { Badge, Button, Card, EmptyState, IconButton, Input, ListRow, Section, Select } from '../ui';

interface FlashcardBrowseListProps {
  cards: FlashcardEntity[];
  activeType: FlashcardType;
  onEdit: (card: FlashcardEntity) => void;
}

const PAGE_SIZE = 50;

export const FlashcardBrowseList: React.FC<FlashcardBrowseListProps> = ({
  cards,
  activeType,
  onEdit,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'semua' | 'due' | 'dikuasai'>('semua');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const today = todayStr();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards.filter((c) => {
      if (statusFilter === 'due' && c.dueDate > today) return false;
      if (statusFilter === 'dikuasai' && c.intervalDays < 6) return false;
      if (!q) return true;
      return (
        c.hanzi.toLowerCase().includes(q) ||
        c.pinyin.toLowerCase().includes(q) ||
        (c.meaningId || c.meaning).toLowerCase().includes(q) ||
        (c.soal?.questionPrompt || '').toLowerCase().includes(q)
      );
    });
  }, [cards, search, statusFilter, today]);

  const shown = filtered.slice(0, visibleLimit);

  const typeLabel = activeType === 'kosakata' ? 'Kosakata' : activeType === 'kalimat' ? 'Kalimat' : 'Soal';

  return (
    <Section title={`Daftar Kartu ${typeLabel} (${filtered.length})`}>
      <div className="flex flex-col sm:flex-row gap-2.5 mb-3">
        <div className="flex-1">
          <Input
            icon="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisibleLimit(PAGE_SIZE);
            }}
            placeholder={`Cari kartu ${typeLabel.toLowerCase()}...`}
          />
        </div>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="sm:w-44"
          aria-label="Filter status flashcard"
        >
          <option value="semua">Semua Status</option>
          <option value="due">Jatuh Tempo</option>
          <option value="dikuasai">Dikuasai (6+ hr)</option>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon="style"
          title={`Belum ada kartu ${typeLabel.toLowerCase()}`}
          description="Tambahkan kartu baru atau pindahkan dari jenis kartu lainnya."
        />
      ) : (
        <div className="space-y-3">
          <Card padding="none" className="divide-y divide-line overflow-hidden">
            {shown.map((c) => {
              const curType = getFlashcardType(c);
              const nextTypeOptions: { id: FlashcardType; label: string }[] = (
                [
                  { id: 'kosakata' as const, label: 'Pindah -> Kosakata' },
                  { id: 'kalimat' as const, label: 'Pindah -> Kalimat' },
                  { id: 'soal' as const, label: 'Pindah -> Soal' },
                ] as { id: FlashcardType; label: string }[]
              ).filter((o) => o.id !== curType);

              return (
                <ListRow
                  key={c.id}
                  title={
                    <div className="flex flex-wrap items-baseline gap-2 min-w-0">
                      <span className="font-chinese font-semibold text-base text-ink truncate">
                        {c.kalimat?.hanzi || c.soal?.hanzi || c.hanzi}
                      </span>
                      {c.pinyin && <span className="text-xs text-primary font-medium">{c.pinyin}</span>}
                      {c.intervalDays >= 6 && <Badge tone="success">Dikuasai</Badge>}
                    </div>
                  }
                  subtitle={
                    curType === 'soal'
                      ? `${c.soal?.questionPrompt || ''} · Kunci: ${c.soal?.correctAnswer || c.meaning}`
                      : c.kalimat?.meaningId || c.meaningId || c.meaning
                  }
                  trailing={
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-xs text-ink-subtle tabular-nums hidden md:inline mr-1">
                        {c.dueDate}
                      </span>
                      <select
                        aria-label="Pindahkan tipe kartu"
                        value=""
                        onChange={(e) => {
                          const v = e.target.value as FlashcardType;
                          if (!v) return;
                          dbActions.moveFlashcardType(c.id, v);
                          showToast(`Kartu dipindahkan ke ${v}.`);
                        }}
                        className="h-9 px-2 rounded-lg border border-line bg-canvas text-xs text-ink-muted cursor-pointer hidden sm:block"
                      >
                        <option value="">Pindah...</option>
                        {nextTypeOptions.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <IconButton
                        icon="edit"
                        label="Edit flashcard"
                        size="sm"
                        variant="ghost"
                        onClick={() => onEdit(c)}
                      />
                      <IconButton
                        icon="delete"
                        label="Hapus flashcard"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          dbActions.deleteFlashcard(c.id);
                          showToast('Kartu dihapus.');
                        }}
                      />
                    </div>
                  }
                />
              );
            })}
          </Card>

          {filtered.length > visibleLimit && (
            <div className="flex justify-center">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setVisibleLimit((n) => n + PAGE_SIZE)}
              >
                Tampilkan lebih banyak ({filtered.length - visibleLimit} tersisa)
              </Button>
            </div>
          )}
        </div>
      )}
    </Section>
  );
};
