import React, { useRef, useEffect, useState, useCallback } from 'react';
import { sanitizeHtml, plainText } from '../lib/sanitize';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeight?: string;
  showCharCount?: boolean;
  isHanzi?: boolean;
  label?: string;
  className?: string;
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  placeholder = 'Ketik di sini...',
  minHeight = '110px',
  showCharCount = false,
  isHanzi = false,
  label,
  className = '',
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    bulletList: false,
    numberList: false,
  });

  useEffect(() => {
    if (editorRef.current && document.activeElement !== editorRef.current) {
      const sanitized = sanitizeHtml(value || '');
      if (editorRef.current.innerHTML !== sanitized) {
        editorRef.current.innerHTML = sanitized;
      }
    }
  }, [value]);

  const updateActiveStates = useCallback(() => {
    if (typeof document === 'undefined') return;
    try {
      setActiveFormats({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        bulletList: document.queryCommandState('insertUnorderedList'),
        numberList: document.queryCommandState('insertOrderedList'),
      });
    } catch {
      // queryCommandState may fail if editor not active
    }
  }, []);

  const emitChange = useCallback(() => {
    if (!editorRef.current) return;
    const raw = editorRef.current.innerHTML;
    const clean = sanitizeHtml(raw);
    onChange(clean);
    updateActiveStates();
  }, [onChange, updateActiveStates]);

  const executeCommand = (cmd: string, val: string | undefined = undefined) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    try {
      document.execCommand(cmd, false, val);
    } catch {
      // fallback
    }
    emitChange();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      range.deleteContents();
      const br = document.createElement('br');
      range.insertNode(br);
      range.setStartAfter(br);
      range.setEndAfter(br);
      selection.removeAllRanges();
      selection.addRange(range);
      emitChange();
      return;
    }

    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        executeCommand('bold');
      } else if (e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        executeCommand('italic');
      } else if (e.key === 'u' || e.key === 'U') {
        e.preventDefault();
        executeCommand('underline');
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    range.deleteContents();

    const lines = text.split(/\r\n|\r|\n/);
    const fragment = document.createDocumentFragment();
    lines.forEach((line, index) => {
      if (index > 0) fragment.appendChild(document.createElement('br'));
      fragment.appendChild(document.createTextNode(line));
    });
    range.insertNode(fragment);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
    emitChange();
  };

  const charCount = plainText(value).length;

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-ink">{label}</label>
          {showCharCount && (
            <span className="text-xs text-ink-muted tabular-nums">{charCount} karakter</span>
          )}
        </div>
      )}

      <div className="rounded-xl border border-line bg-surface overflow-hidden focus-within:border-primary transition-colors">
        <div className="flex items-center gap-1 px-2 py-1.5 bg-canvas border-b border-line text-ink-muted overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => executeCommand('bold')}
            className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-xs transition-colors cursor-pointer shrink-0 ${
              activeFormats.bold ? 'bg-primary text-white' : 'hover:bg-primary-soft hover:text-primary'
            }`}
            title="Tebal (Ctrl+B)"
          >
            <span className="material-symbols-outlined text-[18px] leading-none">format_bold</span>
          </button>

          <button
            type="button"
            onClick={() => executeCommand('italic')}
            className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-xs transition-colors cursor-pointer shrink-0 ${
              activeFormats.italic ? 'bg-primary text-white' : 'hover:bg-primary-soft hover:text-primary'
            }`}
            title="Miring (Ctrl+I)"
          >
            <span className="material-symbols-outlined text-[18px] leading-none">format_italic</span>
          </button>

          <button
            type="button"
            onClick={() => executeCommand('underline')}
            className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-xs transition-colors cursor-pointer shrink-0 ${
              activeFormats.underline ? 'bg-primary text-white' : 'hover:bg-primary-soft hover:text-primary'
            }`}
            title="Garis Bawah (Ctrl+U)"
          >
            <span className="material-symbols-outlined text-[18px] leading-none">format_underlined</span>
          </button>

          <div className="w-px h-5 bg-line mx-1 shrink-0" />

          <button
            type="button"
            onClick={() => executeCommand('insertUnorderedList')}
            className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-xs transition-colors cursor-pointer shrink-0 ${
              activeFormats.bulletList ? 'bg-primary text-white' : 'hover:bg-primary-soft hover:text-primary'
            }`}
            title="Daftar Poin"
          >
            <span className="material-symbols-outlined text-[18px] leading-none">format_list_bulleted</span>
          </button>

          <button
            type="button"
            onClick={() => executeCommand('insertOrderedList')}
            className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-xs transition-colors cursor-pointer shrink-0 ${
              activeFormats.numberList ? 'bg-primary text-white' : 'hover:bg-primary-soft hover:text-primary'
            }`}
            title="Daftar Angka"
          >
            <span className="material-symbols-outlined text-[18px] leading-none">format_list_numbered</span>
          </button>

          <div className="w-px h-5 bg-line mx-1 shrink-0" />

          <button
            type="button"
            onClick={() => executeCommand('removeFormat')}
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-xs hover:bg-primary-soft hover:text-primary transition-colors cursor-pointer shrink-0"
            title="Hapus Pemformatan"
          >
            <span className="material-symbols-outlined text-[18px] leading-none">format_clear</span>
          </button>
        </div>

        <div
          ref={editorRef}
          contentEditable
          onInput={emitChange}
          onBlur={emitChange}
          onKeyUp={updateActiveStates}
          onMouseUp={updateActiveStates}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          style={{ minHeight }}
          data-placeholder={placeholder}
          className={`p-3.5 focus:outline-none whitespace-pre-wrap leading-[1.7] text-base sm:text-sm text-ink ${
            isHanzi ? 'font-chinese text-base' : 'font-sans'
          } empty:before:content-[attr(data-placeholder)] empty:before:text-ink-subtle empty:before:pointer-events-none`}
        />
      </div>
    </div>
  );
};
