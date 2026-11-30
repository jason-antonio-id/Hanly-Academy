import { useState, useEffect } from 'react';

export interface ToastPayload {
  id: number;
  message: string;
  link?: string;
  actionLabel?: string;
}

export interface ChatToastEvent {
  threadId: string;
  recipientRole: 'siswa' | 'guru';
  senderName: string;
  preview: string;
  link: string;
}

type ToastListener = (payload: ToastPayload) => void;
const listeners = new Set<ToastListener>();
const chatListeners = new Set<(ev: ChatToastEvent) => void>();

let toastSeq = 0;

export function showToast(
  message: string = 'Operasi berhasil',
  options?: { link?: string; actionLabel?: string }
) {
  toastSeq += 1;
  const payload: ToastPayload = {
    id: Date.now() * 1000 + (toastSeq % 1000),
    message,
    link: options?.link,
    actionLabel: options?.actionLabel,
  };
  listeners.forEach((listener) => listener(payload));
}

export function emitChatToast(ev: ChatToastEvent) {
  chatListeners.forEach((l) => l(ev));
}

export function useToast() {
  const [toast, setToast] = useState<ToastPayload | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const handleToast: ToastListener = (payload) => {
      setToast(payload);
      clearTimeout(timer);
      timer = setTimeout(() => {
        setToast(null);
      }, 3600);
    };

    listeners.add(handleToast);
    return () => {
      listeners.delete(handleToast);
      clearTimeout(timer);
    };
  }, []);

  return { toastMessage: toast?.message || null, toast, showToast, dismissToast: () => setToast(null) };
}

export function subscribeChatToast(fn: (ev: ChatToastEvent) => void) {
  chatListeners.add(fn);
  return () => {
    chatListeners.delete(fn);
  };
}
