import { NotificationAudience, NotificationEntity, TargetSpec } from './types';
import { getDbSnapshot, persistDb } from './persistence';
import { markTombstone } from '../lib/supabase/repos/syncTombstones';

/**
 * Builds dynamic NotificationAudience from a TargetSpec (A4).
 * Never snapshots student IDs for mode 'all' or 'classes'.
 */
export function buildAudienceFromTarget(target: TargetSpec): NotificationAudience {
  if (target.mode === 'all') {
    return { role: 'siswa', all: true };
  }
  if (target.mode === 'classes') {
    return { role: 'siswa', classIds: [...target.classIds] };
  }
  return { role: 'siswa', studentIds: [...target.studentIds] };
}

export function markNotificationRead(notificationId: string, userKey: string) {
  const db = getDbSnapshot();
  const notifications = db.notifications.map((n) => {
    if (n.id === notificationId && !n.readBy.includes(userKey)) {
      return { ...n, readBy: [...n.readBy, userKey] };
    }
    return n;
  });
  persistDb({ ...db, notifications });
}

export function markNotificationUnread(notificationId: string, userKey: string) {
  const db = getDbSnapshot();
  const notifications = db.notifications.map((n) => {
    if (n.id === notificationId) {
      return { ...n, readBy: n.readBy.filter((e) => e !== userKey) };
    }
    return n;
  });
  persistDb({ ...db, notifications });
}

export function markAllNotificationsRead(userKey: string) {
  const db = getDbSnapshot();
  const notifications = db.notifications.map((n) => {
    if (!n.readBy.includes(userKey)) {
      return { ...n, readBy: [...n.readBy, userKey] };
    }
    return n;
  });
  persistDb({ ...db, notifications });
}

export function prependNotification(
  notifications: NotificationEntity[],
  item: NotificationEntity
): NotificationEntity[] {
  return [item, ...notifications];
}

export function deleteNotification(notificationId: string) {
  markTombstone('notification', notificationId);
  const db = getDbSnapshot();
  const notifications = db.notifications.filter((n) => n.id !== notificationId);
  persistDb({ ...db, notifications });
}
