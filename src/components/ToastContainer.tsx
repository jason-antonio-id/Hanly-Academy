import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useMotionSafe } from '../lib/motion';
import { useToast, subscribeChatToast, showToast } from '../utils/toast';
import { useAuth } from '../context/AuthContext';

export const ToastContainer: React.FC = () => {
  const { toast, dismissToast } = useToast();
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const reduced = useMotionSafe();
  const groupedRef = useRef<{ threadId: string; count: number; lastAt: number }>({
    threadId: '',
    count: 0,
    lastAt: 0,
  });

  useEffect(() => {
    return subscribeChatToast((ev) => {
      if (!user || user.role !== ev.recipientRole) return;
      const isViewingChat =
        (ev.recipientRole === 'siswa' && location.pathname.startsWith('/siswa/chat')) ||
        (ev.recipientRole === 'guru' && location.pathname.startsWith('/guru/chat'));
      if (isViewingChat) return;

      const now = Date.now();
      if (groupedRef.current.threadId === ev.threadId && now - groupedRef.current.lastAt < 10_000) {
        groupedRef.current.count += 1;
      } else {
        groupedRef.current = { threadId: ev.threadId, count: 1, lastAt: now };
      }

      const prefix =
        groupedRef.current.count > 1
          ? `${groupedRef.current.count} pesan baru dari ${ev.senderName}`
          : `${ev.senderName}: ${ev.preview.slice(0, 55)}`;

      showToast(prefix, { link: ev.link, actionLabel: 'Buka Chat' });
    });
  }, [user, location.pathname]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.id}
          initial={{ opacity: 0, y: reduced ? 0 : 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: reduced ? 0 : 12 }}
          transition={{ duration: reduced ? 0.01 : 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="fixed bottom-16 lg:bottom-6 right-4 sm:right-6 z-[110] flex items-center gap-3 px-4 py-3 bg-ink text-white rounded-xl shadow-float border border-primary/40 max-w-sm"
        >
          <span className="material-symbols-outlined text-primary-border text-[18px] shrink-0">info</span>
          <span className="text-xs font-medium flex-1 leading-snug">{toast.message}</span>
          {toast.link && (
            <button
              type="button"
              onClick={() => {
                navigate(toast.link!);
                dismissToast();
              }}
              className="px-2.5 py-1 rounded-lg bg-primary hover:bg-primary-dark text-white text-xs font-medium shrink-0 cursor-pointer"
            >
              {toast.actionLabel || 'Lihat'}
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
