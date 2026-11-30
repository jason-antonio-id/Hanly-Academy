import React from 'react';
import { BRAND } from '../config/brand';
import { CertificateEntity, ClassEntity, StudentEntity } from '../store/types';

interface CertificateDocumentProps {
  student: StudentEntity;
  certificate: CertificateEntity;
  classEntity?: ClassEntity;
  hasTranscript?: boolean;
  onShowTranscript: () => void;
}

export const CertificateDocument: React.FC<CertificateDocumentProps> = ({
  student,
  certificate,
  classEntity,
  hasTranscript = false,
  onShowTranscript,
}) => {
  const issuerName = certificate.issuedBy?.trim() || 'Pengajar Kelas';

  return (
    <div className="bg-surface rounded-sheet p-5 sm:p-10 border-2 border-[#F8D8CF] relative overflow-hidden space-y-6 sm:space-y-8 print:p-0 print:border-none">
      <div className="absolute right-6 top-6 opacity-5 font-chinese font-semibold text-[120px] sm:text-[160px] pointer-events-none select-none">
        {BRAND.shortZh}
      </div>

      <div className="text-center space-y-2 border-b border-[#ECE5DE] pb-5 sm:pb-6">
        <img
          src="/hanly-logo.png"
          alt={`${BRAND.en} Logo`}
          className="w-12 h-12 sm:w-14 sm:h-14 object-contain mx-auto mb-1"
        />
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#FFF2EE] text-[#C2412D] text-xs font-semibold uppercase tracking-wider">
          {BRAND.en.toUpperCase()} · {BRAND.zh}
        </div>
        <h2 className="font-chinese font-semibold text-xl sm:text-3xl text-[#1E1B18] tracking-tight">
          SERTIFIKAT PENYELESAIAN KELAS
        </h2>
        <p className="font-chinese text-xs sm:text-sm text-[#C2412D] font-semibold tracking-wider">
          结 业 证 书 (CERTIFICATE OF CLASS COMPLETION)
        </p>
      </div>

      <div className="text-center space-y-3 max-w-2xl mx-auto">
        <p className="text-xs text-[#5F5850] uppercase tracking-wider font-medium">
          Diberikan kepada:
        </p>
        <h3 className="font-semibold text-2xl sm:text-3xl text-[#1E1B18]">
          {student.name}
          {student.hanzi && (
            <span className="font-chinese text-xl sm:text-2xl text-[#A02918] block sm:inline">
              {' '}({student.hanzi})
            </span>
          )}
        </h3>
        {(student.nim || student.univ) && (
          <p className="text-xs text-[#5F5850]">
            {[student.nim ? `ID: ${student.nim}` : '', student.univ].filter(Boolean).join(' · ')}
          </p>
        )}

        <p className="text-sm text-[#5F5850] leading-relaxed pt-1">
          Telah menyelesaikan seluruh rangkaian pembelajaran, latihan evaluasi, dan ketentuan kehadiran pada kelas:
        </p>

        <div className="p-4 bg-[#FAF8F5] rounded-xl border border-[#ECE5DE] inline-block w-full sm:w-auto">
          <p className="font-semibold text-sm sm:text-base text-[#1E1B18]">
            {classEntity?.name || 'Kelas Bahasa Mandarin'}
          </p>
          <p className="text-xs text-[#5F5850] mt-1 flex flex-wrap items-center justify-center gap-2">
            <span>
              Nilai Rata-Rata: <strong className="text-[#1E1B18] tabular-nums">{certificate.averageScore}%</strong>
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#EDF7ED] text-[#16A34A] font-medium">
              <span className="material-symbols-outlined text-xs">verified</span>
              Selesai · {certificate.grade}
            </span>
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-[#ECE5DE] items-end text-xs">
        <div className="space-y-1">
          <p className="text-xs text-[#5F5850] font-medium">Nomor Seri Verifikasi:</p>
          <p className="font-mono font-semibold text-sm text-[#1E1B18]">{certificate.serial}</p>
          <p className="text-xs text-[#5F5850]">Tanggal Terbit: {certificate.issuedAt}</p>
          {hasTranscript && (
            <button
              type="button"
              onClick={onShowTranscript}
              className="min-h-[40px] text-xs font-medium text-[#C2412D] hover:underline pt-1 inline-flex items-center cursor-pointer"
            >
              Lihat Ringkasan Evaluasi &rarr;
            </button>
          )}
        </div>

        <div className="text-left sm:text-right space-y-1">
          <div className="w-32 h-10 border-b border-[#1E1B18] sm:ml-auto mb-1" />
          <p className="font-semibold text-[#1E1B18] text-sm">{issuerName}</p>
          <p className="text-xs text-[#5F5850]">Pengajar Kelas · {BRAND.en}</p>
        </div>
      </div>
    </div>
  );
};
