import { OFF_TOPIC_REFUSAL } from '../../lib/xiaoBaoGuard';
import type { SpeakingWordMatch } from '../../store/types';
import { AiGatewayError } from './types';
import type { AiSpeechOutput, AiTutorOutput, AiVisionOutput } from './wave2Types';

export function parseAndValidateSpeechOutput(raw: unknown): AiSpeechOutput {
  if (!raw || typeof raw !== 'object') {
    throw new AiGatewayError('model_error', 'Keluaran AI Speaking Coach tidak valid.');
  }
  const obj = raw as Record<string, unknown>;
  const estObj = (
    (obj.estimatedScore && typeof obj.estimatedScore === 'object' ? obj.estimatedScore : null) ||
    (obj.rangeScore && typeof obj.rangeScore === 'object' ? obj.rangeScore : {})
  ) as Record<string, unknown>;

  const low = Math.max(0, Math.min(100, Math.round(Number(estObj.low ?? 60))));
  const high = Math.max(low + 5, Math.min(100, Math.round(Number(estObj.high ?? Math.min(100, low + 12)))));
  const overallConfidence = Math.max(
    0,
    Math.min(1, Number(obj.overallConfidence ?? obj.confidence ?? 0.7))
  );

  const transcriptHanzi = String(obj.transcriptHanzi || obj.transcript || '').trim() || '—';
  const transcriptPinyin = String(obj.transcriptPinyin || obj.pinyinGuess || '').trim() || '—';

  const wordMatches: SpeakingWordMatch[] = Array.isArray(obj.wordMatches)
    ? obj.wordMatches.slice(0, 24).map((w) => {
        const item = (w || {}) as Record<string, unknown>;
        const rawStatus = String(item.status || 'close');
        const status: SpeakingWordMatch['status'] =
          rawStatus === 'match' || rawStatus === 'miss' ? rawStatus : 'close';
        return {
          word: String(item.word || '').trim() || '·',
          pinyin: item.pinyin ? String(item.pinyin) : undefined,
          expectedPinyin: item.expectedPinyin ? String(item.expectedPinyin) : undefined,
          status,
          note: item.note ? String(item.note) : undefined,
        };
      })
    : [];

  const toneFlags = Array.isArray(obj.toneFlags)
    ? obj.toneFlags.map(String).filter(Boolean).slice(0, 5)
    : Array.isArray(obj.toneNotes)
    ? obj.toneNotes.map(String).filter(Boolean).slice(0, 5)
    : ['Perhatikan panjang dan kontur nada pada setiap suku kata.'];

  const tips = Array.isArray(obj.tips)
    ? obj.tips.map(String).filter(Boolean).slice(0, 3)
    : obj.suggestion
    ? [String(obj.suggestion)]
    : ['Putar ulang contoh audio lalu tirukan dengan tempo sedang.'];

  return {
    transcript: transcriptHanzi,
    transcriptHanzi,
    transcriptPinyin,
    pinyinGuess: transcriptPinyin,
    wordMatches,
    toneFlags,
    toneNotes: toneFlags,
    estimatedScore: { low, high },
    rangeScore: { low, high },
    overallConfidence,
    confidence: overallConfidence,
    fluencyNote: String(obj.fluencyNote || 'Tempo pelafalan cukup terjaga.'),
    tips,
    suggestion: tips[0] || String(obj.suggestion || 'Latih bagian yang masih ragu secara perlahan.'),
  };
}

export function parseAndValidateTutorOutput(raw: unknown, fallbackCitations: string[] = []): AiTutorOutput {
  if (!raw || typeof raw !== 'object') {
    throw new AiGatewayError('model_error', 'Keluaran Tutor Xiao Bao tidak valid.');
  }
  const obj = raw as Record<string, unknown>;
  if (Boolean(obj.isOffTopic)) {
    return {
      answer: String(obj.answer || '').trim() || OFF_TOPIC_REFUSAL,
      socraticHint: '',
      citations: [],
      grounded: false,
      isOffTopic: true,
      topicTag: String(obj.topicTag || 'di_luar_topik').slice(0, 48),
      miniQuiz: undefined,
    };
  }

  const citations = Array.isArray(obj.citations)
    ? obj.citations.map((x) => String(x)).filter(Boolean).slice(0, 6)
    : fallbackCitations;

  return {
    answer: String(obj.answer || '').trim() || 'Maaf, asisten belum dapat merangkai jawaban sekarang.',
    socraticHint: String(obj.socraticHint || 'Coba perhatikan konteks kata dan urutan kalimatnya terlebih dahulu.'),
    citations,
    grounded: citations.length > 0 || Boolean(obj.grounded),
    isOffTopic: false,
    topicTag: String(obj.topicTag || 'umum_hsk').slice(0, 48),
    miniQuiz: Array.isArray(obj.miniQuiz)
      ? obj.miniQuiz.slice(0, 3).map((item) => {
          const it = item as Record<string, unknown>;
          const options = Array.isArray(it.options) ? it.options.map(String).slice(0, 4) : ['A', 'B', 'C', 'D'];
          return {
            question: String(it.question || 'Pilih jawaban yang tepat:'),
            hanzi: String(it.hanzi || ''),
            pinyin: String(it.pinyin || ''),
            options: options.length >= 2 ? options : ['Benar', 'Kurang tepat'],
            correctIndex: Math.max(0, Math.min(options.length - 1, Number(it.correctIndex || 0))),
            explanation: String(it.explanation || 'Sesuaikan dengan kosakata materi kelas.'),
          };
        })
      : undefined,
  };
}

export function parseAndValidateVisionOutput(raw: unknown): AiVisionOutput {
  if (!raw || typeof raw !== 'object') {
    const preview = typeof raw === 'string' ? raw : String(raw ?? '');
    console.error('[FotoKata] Gagal parsing keluaran model (300 char):', preview.slice(0, 300));
    throw new AiGatewayError('model_error', 'Keluaran Foto Kata tidak valid.');
  }
  const obj = raw as Record<string, unknown>;
  const refused = Boolean(obj.refused);

  if (refused) {
    return {
      refused: true,
      refusalReason:
        String(obj.refusalReason || '').trim() ||
        'Foto ini tidak bisa diproses. Coba foto benda lain.',
      hanzi: '',
      pinyin: '',
      meaningId: '',
      confidence: 0,
    };
  }

  const firstWord = Array.isArray(obj.words) && obj.words.length > 0
    ? (obj.words[0] as Record<string, unknown>)
    : null;
  const hasPrimaryWord = Boolean(obj.hanzi || obj.hanzi_text || obj.word);
  const source = hasPrimaryWord ? obj : firstWord || obj;

  const hanzi = String(
    source.hanzi || source.hanzi_text || source.word || obj.hanzi || obj.hanzi_text || obj.word || ''
  ).trim();
  const pinyin = String(source.pinyin || obj.pinyin || '').trim();
  const meaningId = String(
    source.meaningId || source.meaning || source.arti || obj.meaningId || obj.meaning || obj.arti || ''
  ).trim();
  if (!hanzi || !pinyin) {
    let preview = '';
    try {
      preview = JSON.stringify(raw);
    } catch {
      preview = String(raw);
    }
    console.error('[FotoKata] Gagal parsing keluaran model (300 char):', preview.slice(0, 300));
    throw new AiGatewayError(
      'model_error',
      'AI belum menemukan benda dengan kosakata Mandarin yang jelas pada foto ini.'
    );
  }

  const rawEx =
    source.exampleSentence && typeof source.exampleSentence === 'object'
      ? (source.exampleSentence as Record<string, unknown>)
      : null;
  const exHanzi = String(rawEx?.hanzi || rawEx?.hanzi_text || rawEx?.word || source.exampleHanzi || '').trim();
  const exPinyin = String(rawEx?.pinyin || source.examplePinyin || '').trim();
  const exMeaning = String(
    rawEx?.meaningId || rawEx?.meaning || rawEx?.arti || source.exampleMeaning || ''
  ).trim();

  const rawConf = Number(source.confidence ?? obj.confidence ?? 0.85);
  const confidence = Math.max(0, Math.min(1, Number.isFinite(rawConf) ? rawConf : 0.85));

  return {
    refused: false,
    objectId: obj.objectId ? String(obj.objectId).trim() : undefined,
    hanzi,
    pinyin,
    meaningId: meaningId || 'benda',
    partOfSpeech: source.partOfSpeech ? String(source.partOfSpeech).trim() : 'kata benda',
    measureWord: source.measureWord ? String(source.measureWord).trim() : undefined,
    exampleSentence: exHanzi
      ? {
          hanzi: exHanzi,
          pinyin: exPinyin,
          meaningId: exMeaning,
        }
      : undefined,
    confidence,
    categoryTag: obj.categoryTag ? String(obj.categoryTag).trim() : undefined,
  };
}
