import { FeedbackEntity } from './types';
import { getDbSnapshot, persistDb } from './persistence';
import { createUniqueId } from '../lib/id';
import { nowDateTimeStr } from '../lib/date';

export function saveFeedback(input: {
  userId: string;
  userName: string;
  role: 'siswa' | 'guru';
  category: string;
  message: string;
  screenshotDataUrl?: string;
}): FeedbackEntity {
  const db = getDbSnapshot();
  const item: FeedbackEntity = {
    id: createUniqueId('fb'),
    userId: input.userId,
    userName: input.userName,
    role: input.role,
    category: input.category,
    message: input.message.trim(),
    screenshotDataUrl: input.screenshotDataUrl,
    createdAt: nowDateTimeStr(),
  };
  const feedbacks = [item, ...(db.feedbacks || [])];
  persistDb({ ...db, feedbacks });
  return item;
}

export function deleteFeedback(feedbackId: string): void {
  const db = getDbSnapshot();
  const feedbacks = (db.feedbacks || []).filter((f) => f.id !== feedbackId);
  persistDb({ ...db, feedbacks });
}
