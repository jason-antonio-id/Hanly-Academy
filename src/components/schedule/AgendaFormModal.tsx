import React from 'react';
import { AgendaEntity, TargetSpec, normalizeTargetSpec } from '../../store/db';
import { todayStr } from '../../lib/date';
import { RichTextEditor } from '../RichTextEditor';
import { TargetPicker } from '../TargetPicker';
import { FileUploader } from '../FileUploader';
import { useIsMobile } from '../../hooks/useIsMobile';
import { Button, FormField, Input, Select, Sheet } from '../ui';

interface AgendaFormModalProps {
  isOpen: boolean;
  editingAgenda: Partial<AgendaEntity> | null;
  onChange: (next: Partial<AgendaEntity>) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const AgendaFormModal: React.FC<AgendaFormModalProps> = ({
  isOpen,
  editingAgenda,
  onChange,
  onSubmit,
  onClose,
}) => {
  const isMobile = useIsMobile();
  const [showAdvanced, setShowAdvanced] = React.useState(false);

  React.useEffect(() => {
    if (isOpen) {
      setShowAdvanced(!isMobile);
    }
  }, [isOpen, isMobile]);

  if (!editingAgenda) return null;

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={editingAgenda.id ? 'Edit Agenda' : 'Buat Jadwal Baru'}
      maxWidth="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" form="agenda-editor-form" icon="check">
            Simpan Agenda
          </Button>
        </>
      }
    >
      <form id="agenda-editor-form" onSubmit={onSubmit} className="space-y-3.5">
        <FormField label="Judul Agenda" required>
          <Input
            type="text"
            required
            value={editingAgenda.title || ''}
            onChange={(e) => onChange({ ...editingAgenda, title: e.target.value })}
            placeholder="Contoh: Sesi Tatap Muka Bab 8 把字句"
            className="text-base sm:text-sm"
          />
        </FormField>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label="Tipe">
            <Select
              value={editingAgenda.type || 'live'}
              onChange={(e) =>
                onChange({ ...editingAgenda, type: e.target.value as AgendaEntity['type'] })
              }
              className="text-base sm:text-sm"
            >
              <option value="live">Live Class</option>
              <option value="tugas">Tugas Mandiri</option>
              <option value="kuis">Kuis Interaktif</option>
              <option value="ujian">Ujian Resmi</option>
              <option value="konsultasi">Konsultasi</option>
            </Select>
          </FormField>

          <FormField label="Tanggal" required>
            <Input
              type="date"
              required
              value={editingAgenda.date || todayStr()}
              onChange={(e) => onChange({ ...editingAgenda, date: e.target.value })}
              className="text-base sm:text-sm"
            />
          </FormField>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <FormField label="Mulai (WIB)">
            <Input
              type="time"
              value={editingAgenda.start || '14:00'}
              onChange={(e) => onChange({ ...editingAgenda, start: e.target.value })}
              className="text-base sm:text-sm"
            />
          </FormField>

          <FormField label="Selesai (WIB)">
            <Input
              type="time"
              value={editingAgenda.end || '15:40'}
              onChange={(e) => onChange({ ...editingAgenda, end: e.target.value })}
              className="text-base sm:text-sm"
            />
          </FormField>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label="Topik / Bahasan">
            <Input
              type="text"
              value={editingAgenda.topic || ''}
              onChange={(e) => onChange({ ...editingAgenda, topic: e.target.value })}
              placeholder="Pembahasan Bab & Tata Bahasa"
              className="text-base sm:text-sm"
            />
          </FormField>

          <FormField label="Tautan Meeting">
            <Input
              type="url"
              value={editingAgenda.meetingLink || ''}
              onChange={(e) => onChange({ ...editingAgenda, meetingLink: e.target.value })}
              placeholder="https://meet.google.com/..."
              className="text-base sm:text-sm"
            />
          </FormField>
        </div>

        {isMobile && (
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-canvas border border-line text-xs font-medium text-ink-muted flex items-center justify-between cursor-pointer tap-press"
          >
            <span>Target Penerima, Catatan &amp; Lampiran</span>
            <span className="material-symbols-outlined text-[18px] text-primary">
              {showAdvanced ? 'expand_less' : 'expand_more'}
            </span>
          </button>
        )}

        {(!isMobile || showAdvanced) && (
          <div className="space-y-4 pt-1">
            <TargetPicker
              value={editingAgenda.target || { mode: 'all', classIds: [], studentIds: [] }}
              onChange={(t: TargetSpec) => {
                const normalized = normalizeTargetSpec(t);
                onChange({
                  ...editingAgenda,
                  target: normalized,
                  classIds: normalized.classIds,
                  participantIds: normalized.studentIds,
                });
              }}
            />

            <RichTextEditor
              label="Catatan Pembelajaran & Arahan Siswa"
              value={editingAgenda.notes || ''}
              onChange={(html) => onChange({ ...editingAgenda, notes: html })}
              placeholder="Tambahkan poin instruksi atau persiapan..."
            />

            <FileUploader
              label="Lampiran Modul / Panduan (PDF / Audio)"
              files={editingAgenda.attachments || []}
              classId={editingAgenda.classIds?.[0] || editingAgenda.target?.classIds?.[0]}
              onChange={(files) => onChange({ ...editingAgenda, attachments: files })}
            />
          </div>
        )}
      </form>
    </Sheet>
  );
};
