import { MaterialEntity } from './types';
import { getDbSnapshot, persistDb } from './persistence';
import { normalizeTargetSpec } from './selectors';
import { buildAudienceFromTarget } from './notifications';
import { nowDateTimeStr } from '../lib/date';
import { createUniqueId } from '../lib/id';
import { clearTombstone, markTombstone } from '../lib/supabase/repos/syncTombstones';

export function saveMaterial(
  matData: Omit<MaterialEntity, 'id' | 'views' | 'likes' | 'createdAt'> & { id?: string }
): MaterialEntity {
  const db = getDbSnapshot();
  const senderName = db.teacherProfile?.name || 'Pengajar';
  const target = normalizeTargetSpec(matData.target, matData.classIds, matData.studentIds);

  let saved: MaterialEntity;
  let materials: MaterialEntity[];

  if (matData.id) {
    const existing = db.materials.find((m) => m.id === matData.id);
    saved = {
      ...matData,
      target,
      classIds: target.classIds,
      studentIds: target.studentIds,
      id: matData.id,
      authorName: matData.authorName || existing?.authorName || senderName,
      views: existing?.views || 1,
      likes: existing?.likes || 0,
      createdAt: existing?.createdAt || nowDateTimeStr(),
    };
    materials = db.materials.map((m) => (m.id === matData.id ? saved : m));
  } else {
    saved = {
      ...matData,
      target,
      classIds: target.classIds,
      studentIds: target.studentIds,
      id: createUniqueId('mat'),
      authorName: matData.authorName || senderName,
      views: 1,
      likes: 0,
      createdAt: nowDateTimeStr(),
    };
    materials = [saved, ...db.materials];
  }

  const notifications = [...db.notifications];
  if (saved.status === 'published') {
    notifications.unshift({
      id: createUniqueId('notif'),
      audience: buildAudienceFromTarget(target),
      title: `Materi Baru: ${saved.title}`,
      body: `${senderName} telah mengunggah modul pembelajaran ${saved.level}.`,
      bodyHtml: `<p>${saved.description || `Materi baru tingkat ${saved.level} telah dipublikasikan.`}</p>`,
      sender: { name: senderName, role: db.teacherProfile?.titleRole || 'Pengajar Senior' },
      meta: [
        { label: 'Tingkat', value: saved.level },
        { label: 'Kategori', value: saved.category },
        { label: 'Lampiran', value: `${saved.attachments?.length || 0} berkas` },
      ],
      attachments: saved.attachments || [],
      actions: [{ label: 'Buka Materi', link: `/siswa/materi?buka=${encodeURIComponent(saved.id)}` }],
      type: 'materi',
      link: `/siswa/materi?buka=${encodeURIComponent(saved.id)}`,
      relatedType: 'material',
      relatedId: saved.id,
      createdAt: nowDateTimeStr(),
      readBy: [],
    });
  }

  clearTombstone('material', saved.id);
  persistDb({ ...db, materials, notifications });
  return saved;
}

export function deleteMaterial(materialId: string) {
  markTombstone('material', materialId);
  const db = getDbSnapshot();
  const materials = db.materials.filter((m) => m.id !== materialId);
  persistDb({ ...db, materials });
}
