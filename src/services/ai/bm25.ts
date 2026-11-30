import type { LessonPlanEntity, MaterialEntity } from '../../store/types';
import type { AiTutorContextChunk } from './wave2Types';

export const MAX_CONTEXT_CHUNKS = 6;
export const MAX_CHUNK_CHARS = 800;

interface InternalDoc {
  id: string;
  title: string;
  sourceType: 'lesson' | 'material';
  text: string;
  tokens: string[];
}

function tokenize(text: string): string[] {
  const lower = String(text || '').toLowerCase();
  const latinWords = lower.match(/[a-z0-9]+/g) || [];
  const hanziChars = lower.match(/[\u4e00-\u9fff]/g) || [];
  const hanziBigrams: string[] = [];
  for (let i = 0; i < hanziChars.length - 1; i++) {
    hanziBigrams.push(hanziChars[i] + hanziChars[i + 1]);
  }
  return [...latinWords, ...hanziChars, ...hanziBigrams];
}

export function extractClassDocuments(params: {
  lessons: LessonPlanEntity[];
  materials: MaterialEntity[];
  classId?: string;
}): AiTutorContextChunk[] {
  const docs: AiTutorContextChunk[] = [];

  params.lessons
    .filter((l) => l.status === 'approved' && (!params.classId || !l.classId || l.classId === params.classId))
    .forEach((l) => {
      const vocabSummary = l.vocabulary
        .slice(0, 10)
        .map((v) => `${v.hanzi} (${v.pinyin}): ${v.meaning}`)
        .join('; ');
      const phasesSummary = l.phases
        .map((p) => `${p.title}: ${p.targetMandarin}`)
        .join(' | ');
      const fullText = `${l.title}. ${l.topic}. Tata bahasa: ${l.grammarFocus}. Kosakata: ${vocabSummary}. Latihan: ${phasesSummary}`;
      docs.push({
        id: l.id,
        title: `${l.title} (${l.hskLevel})`,
        sourceType: 'lesson',
        text: fullText.slice(0, MAX_CHUNK_CHARS),
      });
    });

  params.materials
    .filter(
      (m) =>
        m.status === 'published' &&
        (!params.classId || m.classIds.length === 0 || m.classIds.includes(params.classId))
    )
    .forEach((m) => {
      const fullText = `${m.title} (${m.hanzi}) · Kategori ${m.category} · ${m.description}`;
      docs.push({
        id: m.id,
        title: m.title,
        sourceType: 'material',
        text: fullText.slice(0, MAX_CHUNK_CHARS),
      });
    });

  return docs;
}

export function retrieveTopBm25Chunks(
  query: string,
  candidates: AiTutorContextChunk[],
  limit = MAX_CONTEXT_CHUNKS
): { chunks: AiTutorContextChunk[]; grounded: boolean } {
  if (!candidates || candidates.length === 0) {
    return { chunks: [], grounded: false };
  }

  const queryTokens = Array.from(new Set(tokenize(query)));
  if (queryTokens.length === 0) {
    return {
      chunks: candidates.slice(0, limit).map((c) => ({ ...c, text: c.text.slice(0, MAX_CHUNK_CHARS) })),
      grounded: true,
    };
  }

  const docs: InternalDoc[] = candidates.map((c) => ({
    ...c,
    text: c.text.slice(0, MAX_CHUNK_CHARS),
    tokens: tokenize(`${c.title} ${c.text}`),
  }));

  const N = docs.length;
  const avgDl = docs.reduce((sum, d) => sum + Math.max(1, d.tokens.length), 0) / Math.max(1, N);
  const k1 = 1.5;
  const b = 0.75;

  const df = new Map<string, number>();
  queryTokens.forEach((qt) => {
    let count = 0;
    docs.forEach((d) => {
      if (d.tokens.includes(qt)) count += 1;
    });
    df.set(qt, count);
  });

  const scored = docs.map((d) => {
    const dl = Math.max(1, d.tokens.length);
    let score = 0;
    const tfMap = new Map<string, number>();
    d.tokens.forEach((t) => tfMap.set(t, (tfMap.get(t) || 0) + 1));

    queryTokens.forEach((qt) => {
      const tf = tfMap.get(qt) || 0;
      if (tf === 0) return;
      const docFreq = df.get(qt) || 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const num = tf * (k1 + 1);
      const den = tf + k1 * (1 - b + (b * dl) / avgDl);
      score += idf * (num / den);
    });

    return { doc: d, score };
  });

  scored.sort((a, bScore) => bScore.score - a.score);
  const positive = scored.filter((s) => s.score > 0).slice(0, limit);
  if (positive.length === 0) {
    return { chunks: [], grounded: false };
  }

  return {
    chunks: positive.map((s) => ({
      id: s.doc.id,
      title: s.doc.title,
      sourceType: s.doc.sourceType,
      text: s.doc.text.slice(0, MAX_CHUNK_CHARS),
    })),
    grounded: true,
  };
}
