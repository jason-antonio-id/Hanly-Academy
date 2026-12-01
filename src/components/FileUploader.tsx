import React, { useState } from 'react';
import { MAX_FILE_SIZE_BYTES } from '../utils/idb';
import { showToast } from '../utils/toast';
import { createUniqueId } from '../lib/id';
import { uploadPrivateFile } from '../lib/supabase/repos/storageRepo';
import { useAuth } from '../context/AuthContext';

export interface FileAttachmentMeta {
  id: string;
  name: string;
  size: number;
  mime: string;
  blobKey: string;
}

interface FileUploaderProps {
  files: FileAttachmentMeta[];
  onChange: (files: FileAttachmentMeta[]) => void;
  classId?: string | null;
  maxFiles?: number;
  accept?: string;
  label?: string;
}

export const FileUploader: React.FC<FileUploaderProps> = ({
  files,
  onChange,
  classId,
  maxFiles = 5,
  accept = '.pdf,.mp3,.zip,.docx',
  label = 'Lampirkan Berkas Materi / Modul (Maks 20 MB)',
}) => {
  const { user } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    if (files.length + fileList.length > maxFiles) {
      showToast(`Maksimum ${maxFiles} berkas yang dapat diunggah`);
      return;
    }

    setUploading(true);
    const newFiles: FileAttachmentMeta[] = [...files];

    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      if (file.size > MAX_FILE_SIZE_BYTES) {
        showToast(`Berkas "${file.name}" melebihi batas 20 MB`);
        continue;
      }

      try {
        const { blobKey, uploaded } = await uploadPrivateFile({
          bucket: 'materials',
          blob: file,
          fileName: file.name,
          ownerId: user?.id || 'local',
          classId: classId || undefined,
        });
        newFiles.push({
          id: createUniqueId('att'),
          name: file.name,
          size: file.size,
          mime: file.type || 'application/octet-stream',
          blobKey,
        });
        showToast(
          uploaded
            ? `Berkas "${file.name}" berhasil diunggah dan siap disinkronkan.`
            : `Berkas "${file.name}" disimpan lokal (akan diunggah saat sinkronisasi).`
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Gagal menyimpan';
        showToast(`Gagal menyimpan ${file.name}: ${msg}`);
      }
    }

    onChange(newFiles);
    setUploading(false);
  };

  const removeFile = (id: string) => {
    onChange(files.filter((f) => f.id !== id));
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-3">
      {label && (
        <label className="block text-sm font-medium text-ink">
          {label}
        </label>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`border-2 border-dashed rounded-xl p-5 text-center transition-colors relative ${
          isDragOver
            ? 'border-primary bg-primary-soft'
            : 'border-line bg-canvas hover:border-primary/60'
        }`}
      >
        <input
          type="file"
          multiple
          accept={accept}
          onChange={(e) => handleFiles(e.target.files)}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
          disabled={uploading}
        />
        <div className="flex flex-col items-center justify-center gap-1.5 pointer-events-none">
          <span className="material-symbols-outlined text-[22px] text-primary">
            {uploading ? 'sync' : 'cloud_upload'}
          </span>
          <p className="text-xs font-medium text-ink">
            {uploading ? 'Menyimpan berkas ke memori...' : 'Tarik & Lepas berkas atau klik untuk memilih'}
          </p>
          <p className="text-xs text-ink-subtle">
            Mendukung PDF, Audio MP3, Dokumen (Maks. 20 MB per berkas)
          </p>
        </div>
      </div>

      {files.length > 0 && (
        <div className="space-y-2">
          {files.map((file) => (
            <div
              key={file.id}
              className="flex items-center justify-between gap-2 p-2.5 sm:p-3 rounded-xl bg-surface border border-line text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span className="material-symbols-outlined text-[18px] text-primary shrink-0">
                  {file.name.toLowerCase().endsWith('.pdf') ? 'picture_as_pdf' : 'description'}
                </span>
                <span className="font-medium text-ink truncate flex-1 min-w-0">{file.name}</span>
                <span className="text-xs text-ink-subtle shrink-0 tabular-nums">({formatSize(file.size)})</span>
              </div>
              <button
                type="button"
                onClick={() => removeFile(file.id)}
                aria-label={`Hapus berkas ${file.name}`}
                className="w-11 h-11 flex items-center justify-center rounded-lg text-ink-muted hover:text-danger hover:bg-danger-soft transition-colors shrink-0 tap-press cursor-pointer"
                title="Hapus berkas"
              >
                <span className="material-symbols-outlined text-[18px]">delete</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
