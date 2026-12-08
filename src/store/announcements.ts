import { AnnouncementEntity } from './types';
import { getDbSnapshot, persistDb } from './persistence';
import { normalizeTargetSpec } from './selectors';
import { buildAudienceFromTarget } from './notifications';
import { nowDateTimeStr } from '../lib/date';
import { createUniqueId } from '../lib/id';
import { clearTombstone, markTombstone } from '../lib/supabase/repos/syncTombstones';

export function saveAnnouncement(
  annData: Omit<AnnouncementEntity, 'id' | 'createdAt'> & { id?: string }
): AnnouncementEntity {
  const db = getDbSnapshot();
  const target = normalizeTargetSpec(annData.target);

  let saved: AnnouncementEntity;
  let announcements: AnnouncementEntity[];

  if (annData.id) {
    const existing = db.announcements.find((a) => a.id === annData.id);
    saved = {
      ...annData,
      target,
      id: annData.id,
      createdAt: existing?.createdAt || nowDateTimeStr(),
    };
    announcements = db.announcements.map((a) => (a.id === annData.id ? saved : a));
  } else {
    saved = {
      ...annData,
      target,
      id: createUniqueId('ann'),
      createdAt: nowDateTimeStr(),
    };
    announcements = [saved, ...db.announcements];
  }

  const notifications = db.notifications.filter(
    (n) => !(n.relatedType === 'announcement' && n.relatedId === saved.id) && n.id !== `notif-${saved.id}`
  );

  if (saved.status === 'sent') {
    notifications.unshift({
      id: createUniqueId('notif'),
      audience: buildAudienceFromTarget(target),
      title: `Pengumuman: ${saved.title}`,
      body: saved.body.replace(/<[^>]+>/g, '').slice(0, 100),
      bodyHtml: saved.body,
      sender: {
        name: db.teacherProfile?.name || 'Pengajar',
        role: db.teacherProfile?.titleRole || 'Pengajar Mandarin',
      },
      meta: [
        { label: 'Kategori', value: saved.category },
        { label: 'Prioritas', value: saved.priority },
        { label: 'Tanggal', value: saved.sendAt },
      ],
      attachments: saved.attachments || [],
      actions: [{ label: 'Lihat Pengumuman', link: '/siswa' }],
      type: 'pengumuman',
      link: '/siswa',
      relatedType: 'announcement',
      relatedId: saved.id,
      createdAt: nowDateTimeStr(),
      readBy: [],
    });
  }

  clearTombstone('announcement', saved.id);
  persistDb({ ...db, announcements, notifications });
  return saved;
}

export function deleteAnnouncement(annId: string) {
  markTombstone('announcement', annId);
  const db = getDbSnapshot();
  const removedNotifs = db.notifications.filter(
    (n) => (n.relatedType === 'announcement' && n.relatedId === annId) || n.id === `notif-${annId}`
  );
  for (const n of removedNotifs) {
    markTombstone('notification', n.id);
  }
  const announcements = db.announcements.filter((a) => a.id !== annId);
  const notifications = db.notifications.filter(
    (n) => !(n.relatedType === 'announcement' && n.relatedId === annId) && n.id !== `notif-${annId}`
  );
  persistDb({ ...db, announcements, notifications });
}
