// @vitest-environment happy-dom
import React, { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Input, Sheet } from '../components/ui';
import { RichTextEditor } from '../components/RichTextEditor';
import { BottomSheet } from '../components/mobile/BottomSheet';
import { FullScreenSheet } from '../components/mobile/FullScreenSheet';
import { FilePreviewModal } from '../components/FilePreviewModal';
import { NotificationCenterModal } from '../components/NotificationCenterModal';
import { AnimatedModal } from '../lib/motion';

beforeAll(() => {
  if (typeof Element !== 'undefined') {
    Element.prototype.animate = (() => ({
      finished: Promise.resolve(),
      ready: Promise.resolve(),
      playState: 'finished',
      currentTime: 0,
      playbackRate: 1,
      startTime: 0,
      cancel: () => {},
      finish: () => {},
      pause: () => {},
      play: () => {},
      reverse: () => {},
      persist: () => {},
      commitStyles: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
      onfinish: null,
      oncancel: null,
      onremove: null,
      effect: null,
      id: '',
      pending: false,
      replaceState: 'active',
      timeline: null,
      updatePlaybackRate: () => {},
    })) as unknown as typeof Element.prototype.animate;
  }
});

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'guru-1', name: 'Laoshi', email: 'guru@hanly.id', role: 'guru' },
  }),
}));

afterEach(() => {
  cleanup();
});

function AnnouncementSheetHarness() {
  const [isOpen, setIsOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  return (
    <div>
      <button type="button" onClick={() => setIsOpen(true)}>
        Buat Pengumuman
      </button>
      <Sheet
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Buat Pengumuman"
      >
        <Input
          aria-label="Judul Pengumuman"
          value={title}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)}
        />
        <RichTextEditor
          label="Isi Pengumuman"
          value={body}
          onChange={(html) => setBody(html)}
        />
      </Sheet>
    </div>
  );
}

describe('Focus stability in Sheet and modals with inline onClose', () => {
  it('menjaga fokus di Input saat mengetik 20 karakter berturut-turut di dalam Sheet', async () => {
    render(<AnnouncementSheetHarness />);
    const trigger = screen.getByRole('button', { name: 'Buat Pengumuman' });
    trigger.focus();
    fireEvent.click(trigger);

    const input = await screen.findByLabelText('Judul Pengumuman');
    await new Promise((r) => setTimeout(r, 25));
    input.focus();
    expect(document.activeElement).toBe(input);

    const text = 'Pengumuman Penting!!'; // 20 karakter
    let current = '';
    for (const ch of text) {
      current += ch;
      fireEvent.change(input, { target: { value: current } });
      await new Promise((r) => setTimeout(r, 15));
      expect(document.activeElement).toBe(input);
    }

    expect((input as HTMLInputElement).value).toBe(text);
    expect((input as HTMLInputElement).value.length).toBe(20);
  });

  it('menjaga fokus di RichTextEditor saat mengetik 20 karakter berturut-turut di dalam Sheet', async () => {
    render(<AnnouncementSheetHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Buat Pengumuman' }));

    await screen.findByLabelText('Judul Pengumuman');
    const editor = document.querySelector('[contenteditable="true"]') as HTMLElement | null;
    expect(editor).not.toBeNull();
    if (!editor) return;

    await new Promise((r) => setTimeout(r, 25));
    editor.focus();
    expect(document.activeElement).toBe(editor);

    const text = 'Jadwal ujian Jumat!!'; // 20 karakter
    let current = '';
    for (const ch of text) {
      current += ch;
      editor.textContent = current;
      fireEvent.input(editor);
      await new Promise((r) => setTimeout(r, 15));
      expect(document.activeElement).toBe(editor);
    }

    expect(editor.textContent).toBe(text);
    expect(editor.textContent?.length).toBe(20);
  });

  it('menjaga fokus di dalam BottomSheet, FullScreenSheet, dan AnimatedModal walau onClose inline', async () => {
    function MultiModalHarness() {
      const [mode, setMode] = useState<'none' | 'bottom' | 'full' | 'anim'>('none');
      const [val, setVal] = useState('');
      return (
        <div>
          <button type="button" onClick={() => setMode('bottom')}>Open Bottom</button>
          <button type="button" onClick={() => setMode('full')}>Open Full</button>
          <button type="button" onClick={() => setMode('anim')}>Open Anim</button>

          <BottomSheet isOpen={mode === 'bottom'} onClose={() => setMode('none')} title="Bottom">
            <input aria-label="bottom-input" value={val} onChange={(e) => setVal(e.target.value)} />
          </BottomSheet>

          <FullScreenSheet isOpen={mode === 'full'} onClose={() => setMode('none')} title="Full">
            <input aria-label="full-input" value={val} onChange={(e) => setVal(e.target.value)} />
          </FullScreenSheet>

          <AnimatedModal isOpen={mode === 'anim'} onClose={() => setMode('none')} maxWidth="max-w-md">
            <input aria-label="anim-input" value={val} onChange={(e) => setVal(e.target.value)} />
          </AnimatedModal>
        </div>
      );
    }

    render(<MultiModalHarness />);

    for (const [btnLabel, inputLabel] of [
      ['Open Bottom', 'bottom-input'],
      ['Open Full', 'full-input'],
      ['Open Anim', 'anim-input'],
    ] as const) {
      fireEvent.click(screen.getByRole('button', { name: btnLabel }));
      const inp = await screen.findByLabelText(inputLabel);
      await new Promise((r) => setTimeout(r, 25));
      inp.focus();
      for (let i = 0; i < 5; i++) {
        fireEvent.change(inp, { target: { value: 'abcde'.slice(0, i + 1) } });
        await new Promise((r) => setTimeout(r, 15));
        expect(document.activeElement).toBe(inp);
      }
      fireEvent.keyDown(window, { key: 'Escape' });
      await new Promise((r) => setTimeout(r, 20));
    }
  });

  it('merender FilePreviewModal dan NotificationCenterModal serta mendukung Escape via onCloseRef', async () => {
    let closedPreview = false;
    const { rerender } = render(
      <MemoryRouter>
        <FilePreviewModal
          isOpen={true}
          onClose={() => {
            closedPreview = true;
          }}
          file={{
            id: 'f1',
            name: 'catatan.txt',
            size: 10,
            mime: 'text/plain',
            blobKey: 'materials/f1.txt',
          }}
        />
      </MemoryRouter>
    );
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(closedPreview).toBe(true);

    let closedNotif = false;
    rerender(
      <MemoryRouter>
        <NotificationCenterModal
          isOpen={true}
          onClose={() => {
            closedNotif = true;
          }}
          notifications={[]}
          userEmail="guru@hanly.id"
          userId="guru-1"
        />
      </MemoryRouter>
    );
    await new Promise((r) => setTimeout(r, 20));
    const searchInputs = screen.getAllByPlaceholderText(/Cari notifikasi/i);
    const searchInput = searchInputs[0];
    searchInput.focus();
    fireEvent.change(searchInput, { target: { value: 'Ujian' } });
    await new Promise((r) => setTimeout(r, 15));
    expect(document.activeElement).toBe(searchInput);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(closedNotif).toBe(true);
  });
});
