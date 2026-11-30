import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getStudentClassesEnabledForFeature } from '../../store/aiConsentStore';
import { useDb } from '../../store/db';
import { XiaoBaoAvatar } from './XiaoBaoAvatar';

interface XiaoBaoFabProps {
  topicHint?: string;
}

export const XiaoBaoFab: React.FC<XiaoBaoFabProps> = ({ topicHint }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { db } = useDb();

  const student =
    db.students.find(
      (s) => (user?.studentId && s.id === user.studentId) || s.email.toLowerCase() === (user?.email || '').toLowerCase()
    ) || db.students[0];
  const studentId = student?.id || 'stu-1';

  const enabled = getStudentClassesEnabledForFeature(studentId, 'tutor').length > 0;
  if (!enabled) return null;

  const targetUrl = topicHint
    ? `/siswa/xiaobao?q=${encodeURIComponent(topicHint)}`
    : '/siswa/xiaobao';

  return (
    <button
      type="button"
      onClick={() => navigate(targetUrl)}
      aria-label="Tanya Tutor Xiao Bao"
      className="fixed bottom-20 lg:bottom-6 right-4 z-30 min-h-[48px] pl-2 pr-3.5 py-1.5 rounded-full bg-surface border border-primary-border flex items-center gap-2 hover:bg-primary-soft transition-colors cursor-pointer tap-press"
    >
      <XiaoBaoAvatar size={32} />
      <span className="text-xs font-semibold text-ink">Tanya Xiao Bao</span>
    </button>
  );
};
