import React, { useMemo, useState } from 'react';
import { Badge, Button, Card, Input } from '../ui';
import { dbActions, useDb } from '../../store/db';

interface ClassForumPanelProps {
  classId: string;
  agendaId?: string;
  viewerId: string;
  viewerName: string;
  viewerRole: 'guru' | 'siswa';
}

export const ClassForumPanel: React.FC<ClassForumPanelProps> = ({
  classId,
  agendaId,
  viewerId,
  viewerName,
  viewerRole,
}) => {
  const { db } = useDb();
  const [text, setText] = useState('');

  const messages = useMemo(() => {
    const all = (db.forumMessages || []).filter(
      (m) => m.classId === classId && (!agendaId || !m.agendaId || m.agendaId === agendaId)
    );
    return [...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [db.forumMessages, classId, agendaId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    dbActions.postForumMessage({
      classId,
      agendaId,
      authorId: viewerId,
      authorName: viewerName,
      authorRole: viewerRole,
      text: text.trim(),
    });
    setText('');
  };

  return (
    <div className="space-y-3">
      <form onSubmit={handleSubmit} className="flex gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Tulis pertanyaan atau catatan diskusi kelas..."
          className="flex-1"
        />
        <Button type="submit" size="sm" icon="send" disabled={!text.trim()}>
          Kirim
        </Button>
      </form>

      {messages.length === 0 ? (
        <Card padding="md" className="text-center">
          <p className="text-xs text-ink-muted">Belum ada diskusi di forum kelas ini. Mulai dengan mengirim pertanyaan.</p>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {messages.map((msg) => (
            <Card key={msg.id} padding="sm" className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-semibold text-ink">{msg.authorName}</span>
                  <Badge tone={msg.authorRole === 'guru' ? 'primary' : 'neutral'}>
                    {msg.authorRole === 'guru' ? 'Laoshi' : 'Siswa'}
                  </Badge>
                  {msg.referenceLabel && <Badge tone="neutral">{msg.referenceLabel}</Badge>}
                </div>
                <span className="text-xs text-ink-subtle">{msg.createdAt}</span>
              </div>
              <p className="text-sm text-ink leading-relaxed whitespace-pre-wrap">{msg.text}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
