import { putBlob } from '../../utils/idb';
import { createUniqueId } from '../../lib/id';
import { plainText } from '../../lib/sanitize';
import { EDUCATION_LEVEL_LABELS, FileAttachment, LessonPlanEntity } from '../../store/types';
import { isSupabaseConfigured, supabase } from '../../lib/supabase/client';
import { uploadPrivateFile } from '../../lib/supabase/repos/storageRepo';

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildLessonSyllabusHtml(plan: LessonPlanEntity): string {
  const eduLabel = EDUCATION_LEVEL_LABELS[plan.educationLevel] || plan.educationLevel;
  const objectivesHtml = plan.objectives
    .map((o) => `<li>${escapeHtml(plainText(o))}</li>`)
    .join('');

  const vocabRows = plan.vocabulary
    .map(
      (v) =>
        `<tr>
          <td style="padding:8px;border:1px solid rgb(222,213,204);font-weight:600;">${escapeHtml(v.hanzi)}</td>
          <td style="padding:8px;border:1px solid rgb(222,213,204);">${escapeHtml(v.pinyin)}</td>
          <td style="padding:8px;border:1px solid rgb(222,213,204);">${escapeHtml(v.meaning)}</td>
          <td style="padding:8px;border:1px solid rgb(222,213,204);">${escapeHtml(v.exampleHanzi || '-')}</td>
        </tr>`
    )
    .join('');

  const phasesHtml = plan.phases
    .map(
      (p, i) => `
      <div style="margin-bottom:14px;padding:12px;border:1px solid rgb(236,229,222);border-radius:10px;background:white;">
        <div style="font-weight:600;margin-bottom:4px;">${i + 1}. ${escapeHtml(p.title)} (${p.durationMinutes} menit · Peran: ${escapeHtml(p.role)})</div>
        <div style="font-size:13px;color:rgb(95,88,80);margin-bottom:4px;"><strong>Langkah guru:</strong> ${escapeHtml(p.teacherSteps)}</div>
        <div style="font-size:13px;color:rgb(95,88,80);margin-bottom:4px;"><strong>Aktivitas siswa:</strong> ${escapeHtml(p.studentActivity)}</div>
        <div style="font-size:13px;"><strong>Target Mandarin:</strong> ${escapeHtml(p.targetMandarin)}</div>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(plan.title)} — Silabus Hanly Academy</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: rgb(30,27,24); background: rgb(250,248,245); max-width: 820px; margin: 24px auto; padding: 24px; line-height: 1.6; }
  h1 { font-size: 22px; margin: 0 0 6px; }
  h2 { font-size: 16px; margin: 20px 0 8px; border-bottom: 1px solid rgb(236,229,222); padding-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; background: white; font-size: 13px; }
  th { text-align: left; padding: 8px; border: 1px solid rgb(222,213,204); background: rgb(244,239,234); }
  .meta { font-size: 13px; color: rgb(95,88,80); margin-bottom: 16px; }
  .note { margin-top: 24px; font-size: 12px; color: rgb(95,88,80); border-top: 1px solid rgb(236,229,222); padding-top: 10px; }
</style>
</head>
<body>
  <h1>${escapeHtml(plan.title)}</h1>
  <div class="meta">Topik: ${escapeHtml(plan.topic)} · ${escapeHtml(plan.hskLevel)} · ${escapeHtml(eduLabel)} · ${plan.durationMinutes} Menit · Gaya: ${escapeHtml(plan.teachingStyle)}</div>
  <h2>Tujuan Pembelajaran</h2>
  <ul>${objectivesHtml}</ul>
  <h2>Kosakata Inti</h2>
  <table>
    <thead><tr><th>Hanzi</th><th>Pinyin</th><th>Arti</th><th>Contoh Kalimat</th></tr></thead>
    <tbody>${vocabRows}</tbody>
  </table>
  <h2>Fokus Tata Bahasa</h2>
  <p>${escapeHtml(plainText(plan.grammarFocus))}</p>
  <h2>Alur Sesi Pembelajaran</h2>
  ${phasesHtml}
  <h2>Refleksi & Tugas Rumah</h2>
  <p><strong>Refleksi:</strong> ${escapeHtml(plainText(plan.closingReflection))}</p>
  <p><strong>Tugas rumah:</strong> ${escapeHtml(plainText(plan.homeworkSuggestion))}</p>
  <div class="note">Status: ${escapeHtml(plan.status)} · ${plan.reviewedBy ? `Ditinjau oleh ${escapeHtml(plan.reviewedBy)}` : 'Menunggu persetujuan guru'} · Hanly Academy</div>
</body>
</html>`;
}

export function downloadLessonSyllabusFile(plan: LessonPlanEntity): void {
  const html = buildLessonSyllabusHtml(plan);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = plan.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'silabus-mandarin';
  a.href = url;
  a.download = `${safeName}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function createLessonSyllabusAttachment(plan: LessonPlanEntity): Promise<FileAttachment> {
  const html = buildLessonSyllabusHtml(plan);
  const blob = new Blob([html], { type: 'text/html' });
  const safeSlug = plan.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 36) || 'silabus';
  const fileName = `Silabus_${safeSlug}.html`;
  let blobKey = createUniqueId('blob_syllabus');

  if (isSupabaseConfigured && supabase) {
    try {
      const { data } = await supabase.auth.getUser();
      if (data?.user?.id) {
        const uploaded = await uploadPrivateFile({
          bucket: 'materials',
          blob,
          fileName,
          ownerId: data.user.id,
        });
        blobKey = uploaded.blobKey;
        return {
          id: createUniqueId('att_syllabus'),
          name: fileName,
          size: blob.size,
          mime: 'text/html',
          blobKey,
        };
      }
    } catch {}
  }

  await putBlob(blobKey, blob, fileName);
  return {
    id: createUniqueId('att_syllabus'),
    name: fileName,
    size: blob.size,
    mime: 'text/html',
    blobKey,
  };
}
