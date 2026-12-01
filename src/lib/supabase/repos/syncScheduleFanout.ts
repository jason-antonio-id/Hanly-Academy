import type { AgendaEntity, ClassEntity, HanlyDatabase, TargetSpec } from '../../../store/types';
import type { User } from '../../../types';
import type { OutboxMutationItem } from '../../sync/outboxIdb';
import { getWeekdayNameID } from '../../../lib/date';
import { fanoutNotificationRpc } from './commsRepo';

export async function fanoutClassSyncEvent(
  cls: ClassEntity,
  item: OutboxMutationItem,
  user: User,
  db: HanlyDatabase
): Promise<void> {
  if (!item.eventHint) return;
  const teacherName = db.teacherProfile?.name || user.name || 'Pengajar';

  if (item.eventHint === 'class_cancelled') {
    const reason = (cls.cancelReason || '').trim();
    await fanoutNotificationRpc({
      type: 'kelas',
      title: `Kelas Dibatalkan: ${cls.code}`,
      body: reason
        ? `Kelas ${cls.name} dibatalkan oleh ${teacherName}. Catatan pengajar: ${reason}`
        : `Kelas ${cls.name} dibatalkan sementara oleh ${teacherName}.`,
      bodyHtml: `<p>Kelas <strong>${cls.code} - ${cls.name}</strong> telah dibatalkan oleh ${teacherName}.</p>${
        reason ? `<p><strong>Catatan pengajar:</strong> ${reason}</p>` : ''
      }`,
      meta: [
        { label: 'Kelas', value: `${cls.code} (${cls.level})` },
        ...(reason ? [{ label: 'Catatan Pengajar', value: reason }] : []),
      ],
      target: { mode: 'classes', classIds: [cls.id], studentIds: [] },
      link: '/siswa/kelas',
      relatedType: 'class',
      relatedId: cls.id,
    });
  } else if (item.eventHint === 'class_restored') {
    await fanoutNotificationRpc({
      type: 'kelas',
      title: `Kelas Diaktifkan Kembali: ${cls.code}`,
      body: `Kelas ${cls.name} kembali berjalan sesuai jadwal bersama ${teacherName}.`,
      meta: [{ label: 'Kelas', value: `${cls.code} (${cls.level})` }],
      target: { mode: 'classes', classIds: [cls.id], studentIds: [] },
      link: '/siswa/kelas',
      relatedType: 'class',
      relatedId: cls.id,
    });
  } else if (item.eventHint === 'class_weekday_cancelled') {
    const fromDate = item.eventMeta?.cancelledDate || '';
    const weekdayNum = item.eventMeta?.cancelledWeekday ?? 0;
    const weekdayName =
      ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'][weekdayNum] || 'Terjadwal';
    const matchedNotif = db.notifications.find(
      (n) =>
        n.relatedType === 'class' &&
        n.relatedId === cls.id &&
        n.meta?.some((m) => m.label === 'Hari Dibatalkan' && m.value.includes(weekdayName))
    );
    const reason =
      cls.recurrence?.excludedWeekdays?.find((ew) => ew.weekday === weekdayNum && ew.fromDate === fromDate)?.reason ||
      matchedNotif?.meta?.find((m) => m.label === 'Catatan Pengajar')?.value ||
      '';
    await fanoutNotificationRpc({
      type: 'kelas',
      title: `Jadwal Hari ${weekdayName} Dibatalkan: ${cls.code}`,
      body: reason
        ? `Semua sesi hari ${weekdayName} mulai ${fromDate} pada kelas ${cls.name} dibatalkan oleh ${teacherName}. Catatan pengajar: ${reason}`
        : `Semua sesi hari ${weekdayName} mulai ${fromDate} pada kelas ${cls.name} dibatalkan oleh ${teacherName}.`,
      bodyHtml: `<p>Jadwal rutin setiap hari <strong>${weekdayName}</strong> untuk kelas <strong>${cls.code} - ${cls.name}</strong> mulai ${fromDate} telah dibatalkan oleh ${teacherName}.</p>${
        reason ? `<p><strong>Catatan pengajar:</strong> ${reason}</p>` : ''
      }`,
      meta: [
        { label: 'Kelas', value: `${cls.code} (${cls.level})` },
        { label: 'Hari Dibatalkan', value: `Setiap hari ${weekdayName}` },
        ...(fromDate ? [{ label: 'Mulai Tanggal', value: fromDate }] : []),
        ...(reason ? [{ label: 'Catatan Pengajar', value: reason }] : []),
      ],
      target: { mode: 'classes', classIds: [cls.id], studentIds: [] },
      link: '/siswa/jadwal',
      relatedType: 'class',
      relatedId: cls.id,
    });
  } else if (item.eventHint === 'class_occurrence_cancelled') {
    const cancelledDate = item.eventMeta?.cancelledDate || '';
    const matchedNotif = db.notifications.find(
      (n) =>
        n.relatedType === 'class' &&
        n.relatedId === cls.id &&
        n.meta?.some((m) => m.label === 'Tanggal Dibatalkan' && m.value === cancelledDate)
    );
    const reason =
      (cancelledDate && cls.recurrence?.excludedDateReasons?.[cancelledDate]) ||
      matchedNotif?.meta?.find((m) => m.label === 'Catatan Pengajar')?.value ||
      '';
    await fanoutNotificationRpc({
      type: 'kelas',
      title: `Sesi Dibatalkan: ${cls.code} (${cancelledDate})`,
      body: reason
        ? `Sesi kelas ${cls.name} khusus tanggal ${cancelledDate} dibatalkan oleh ${teacherName}. Catatan pengajar: ${reason}`
        : `Sesi kelas ${cls.name} khusus tanggal ${cancelledDate} dibatalkan oleh ${teacherName}.`,
      bodyHtml: `<p>Sesi kelas <strong>${cls.code} - ${cls.name}</strong> khusus tanggal <strong>${cancelledDate}</strong> telah dibatalkan oleh ${teacherName}.</p>${
        reason ? `<p><strong>Catatan pengajar:</strong> ${reason}</p>` : ''
      }`,
      meta: [
        { label: 'Kelas', value: `${cls.code} (${cls.level})` },
        ...(cancelledDate ? [{ label: 'Tanggal Dibatalkan', value: cancelledDate }] : []),
        ...(reason ? [{ label: 'Catatan Pengajar', value: reason }] : []),
      ],
      target: { mode: 'classes', classIds: [cls.id], studentIds: [] },
      link: '/siswa/jadwal',
      relatedType: 'class',
      relatedId: cls.id,
    });
  }
}

export async function fanoutAgendaSyncEvent(
  ag: AgendaEntity,
  target: TargetSpec,
  item: OutboxMutationItem,
  user: User,
  db: HanlyDatabase
): Promise<void> {
  if (
    item.baseUpdatedAt &&
    !ag.cancelled &&
    item.eventHint !== 'agenda_cancelled' &&
    item.eventHint !== 'agenda_occurrence_cancelled' &&
    item.eventHint !== 'agenda_weekday_cancelled'
  ) {
    return;
  }

  const isDaily = ag.recurrence?.frequency === 'daily';
  const isWeekly = ag.recurrence?.frequency === 'weekly';
  const isOccurrenceCancel = item.eventHint === 'agenda_occurrence_cancelled' && !ag.cancelled;
  const isWeekdayCancel = item.eventHint === 'agenda_weekday_cancelled';
  const cancelledDate = item.eventMeta?.cancelledDate || ag.date;
  const weekdayName = getWeekdayNameID(cancelledDate);
  const weekdayNum = item.eventMeta?.cancelledWeekday ?? 0;
  const matchedNotif =
    isOccurrenceCancel || isWeekdayCancel
      ? db.notifications.find(
          (n) =>
            n.relatedType === 'agenda' &&
            n.meta?.some(
              (m) =>
                (m.label === 'Tanggal Dibatalkan' && m.value === cancelledDate) ||
                (m.label === 'Hari Dibatalkan' && m.value.includes(weekdayName))
            )
        )
      : undefined;
  const directReason =
    (isOccurrenceCancel ? ag.recurrence?.excludedDateReasons?.[cancelledDate] : undefined) ||
    (isWeekdayCancel
      ? ag.recurrence?.excludedWeekdays?.find((ew) => ew.weekday === weekdayNum && ew.fromDate === cancelledDate)?.reason
      : undefined) ||
    matchedNotif?.meta?.find((m) => m.label === 'Catatan Pengajar')?.value ||
    (ag.cancelReason || '').trim();
  const noteReason = directReason.trim();
  const teacherName = db.teacherProfile?.name || user.name || 'Pengajar';

  let title = `Agenda Baru: ${ag.title}`;
  let body = `Sesi dijadwalkan pada ${ag.date} pukul ${ag.start} - ${ag.end} WIB.`;
  let bodyHtml = `<p>Sesi pembelajaran <strong>${ag.title}</strong> telah dijadwalkan pada ${ag.date} pukul ${ag.start} - ${ag.end} WIB.</p>`;
  const meta: Array<{ label: string; value: string }> = [
    { label: 'Waktu', value: `${ag.start} - ${ag.end} WIB` },
  ];

  if (isWeekdayCancel) {
    title = `Jadwal Hari ${weekdayName} Dibatalkan: ${ag.title}`;
    body = noteReason
      ? `Semua jadwal setiap hari ${weekdayName} mulai ${cancelledDate} dibatalkan oleh ${teacherName}. Catatan pengajar: ${noteReason}`
      : `Semua jadwal setiap hari ${weekdayName} mulai ${cancelledDate} telah dibatalkan oleh ${teacherName}.`;
    bodyHtml = `<p>Jadwal rutin setiap hari <strong>${weekdayName}</strong> (${ag.title}) mulai <strong>${cancelledDate}</strong> telah dibatalkan oleh ${teacherName}.</p>${
      noteReason ? `<p><strong>Catatan pengajar:</strong> ${noteReason}</p>` : ''
    }`;
    meta.unshift({ label: 'Hari Dibatalkan', value: `Setiap hari ${weekdayName}` }, { label: 'Mulai Tanggal', value: cancelledDate });
    if (noteReason) meta.push({ label: 'Catatan Pengajar', value: noteReason });
  } else if (ag.cancelled) {
    title =
      isDaily || isWeekly
        ? `Seluruh Jadwal Berulang Dibatalkan: ${ag.title}`
        : `Agenda Dibatalkan: ${ag.title}`;
    body =
      isDaily || isWeekly
        ? `Seluruh jadwal rutin "${ag.title}" dibatalkan oleh ${teacherName}.${noteReason ? ` Catatan pengajar: ${noteReason}` : ''}`
        : `Sesi pada ${ag.date} dibatalkan oleh ${teacherName}.${noteReason ? ` Catatan pengajar: ${noteReason}` : ''}`;
    bodyHtml = `<p>${
      isDaily || isWeekly
        ? `Seluruh rangkaian jadwal berulang <strong>${ag.title}</strong> telah dibatalkan oleh ${teacherName}.`
        : `Agenda <strong>${ag.title}</strong> tanggal ${ag.date} telah dibatalkan oleh ${teacherName}.`
    }</p>${noteReason ? `<p><strong>Catatan pengajar:</strong> ${noteReason}</p>` : ''}`;
    meta.unshift({ label: 'Tanggal', value: ag.date });
    if (noteReason) meta.push({ label: 'Catatan Pengajar', value: noteReason });
  } else if (isOccurrenceCancel) {
    title = `Agenda Dibatalkan: ${ag.title}`;
    body = noteReason
      ? `Sesi khusus tanggal ${cancelledDate} dibatalkan oleh ${teacherName}. Catatan pengajar: ${noteReason}`
      : `Sesi khusus tanggal ${cancelledDate} telah dibatalkan oleh ${teacherName}.`;
    bodyHtml = `<p>Agenda <strong>${ag.title}</strong> khusus tanggal <strong>${cancelledDate}</strong> telah dibatalkan oleh ${teacherName}.</p>${
      noteReason ? `<p><strong>Catatan pengajar:</strong> ${noteReason}</p>` : ''
    }`;
    meta.unshift({ label: 'Tanggal Dibatalkan', value: cancelledDate });
    if (noteReason) meta.push({ label: 'Catatan Pengajar', value: noteReason });
  } else if (isWeekly) {
    title = `Jadwal Rutin Setiap ${weekdayName}: ${ag.title}`;
    body = `Sesi dijadwalkan setiap hari ${weekdayName} mulai ${ag.date}${ag.recurrence?.until ? ` s.d. ${ag.recurrence.until}` : ''} pukul ${ag.start} - ${ag.end} WIB.`;
    bodyHtml = `<p>Sesi rutin <strong>${ag.title}</strong> dijadwalkan setiap hari <strong>${weekdayName}</strong> mulai ${ag.date}.</p>`;
  } else if (isDaily) {
    title = `Jadwal Rutin Harian: ${ag.title}`;
    body = `Sesi dijadwalkan setiap hari mulai ${ag.date}${ag.recurrence?.until ? ` s.d. ${ag.recurrence.until}` : ''} pukul ${ag.start} - ${ag.end} WIB.`;
    bodyHtml = `<p>Sesi rutin harian <strong>${ag.title}</strong> dijadwalkan mulai ${ag.date}.</p>`;
  }

  await fanoutNotificationRpc({
    type: 'agenda',
    title,
    body,
    bodyHtml,
    meta,
    attachments: ag.attachments || [],
    target,
    link: '/siswa/jadwal',
    relatedType: 'agenda',
    relatedId: ag.id,
  });
}
