import { QuizQuestion } from '../types';

export const quizQuestions: QuizQuestion[] = [
  {
    type: 'Kosakata',
    sentenceChinese: '他每天早上六点 ____。',
    sentencePinyin: 'Tā měitiān zǎoshang liù diǎn ____.',
    fullSentenceSpeech: '他每天早上六点起床。',
    translation: 'Dia setiap pagi bangun jam enam.',
    options: [
      { text: '起床', pinyin: 'qǐchuáng' },
      { text: '起飞', pinyin: 'qǐfēi' },
      { text: '起立', pinyin: 'qǐlì' },
      { text: '起作用', pinyin: 'qǐ zuòyòng' }
    ],
    correctIndex: 0,
    explanation: '起床 (qǐchuáng) berarti "bangun tidur", pasangan yang tepat untuk rutinitas waktu pagi. 起飞 (lepas landas pesawat), 起立 (berdiri), dan 起作用 (berfungsi/berefek).'
  },
  {
    type: 'Tata Bahasa · 把字句',
    sentenceChinese: '请你把桌子上的水果 ____。',
    sentencePinyin: 'Qǐng nǐ bǎ zhuōzi shang de shuǐguǒ ____.',
    fullSentenceSpeech: '请你把桌子上的水果吃了吧。',
    translation: 'Tolong makanlah buah yang ada di atas meja.',
    options: [
      { text: '看', pinyin: 'kàn' },
      { text: '吃了吧', pinyin: 'chī le ba' },
      { text: '去', pinyin: 'qù' },
      { text: '想', pinyin: 'xiǎng' }
    ],
    correctIndex: 1,
    explanation: 'Pola kalimat 把 (bǎ) memerlukan kata kerja yang diikuti hasil atau disposisi (disposal). Kata kerja tunggal biasa seperti 看/去/想 tidak bisa berdiri sendiri di akhir kalimat 把 tanpa pelengkap. "吃了吧" memenuhi kaidah hasil tindakan.'
  },
  {
    type: 'Tata Bahasa · 比较句',
    sentenceChinese: '今天的天气比昨天 ____ 一点儿。',
    sentencePinyin: 'Jīntiān de tiānqì bǐ zuótiān ____ yīdiǎnr.',
    fullSentenceSpeech: '今天的天气比昨天冷一点儿。',
    translation: 'Cuaca hari ini sedikit lebih dingin dibandingkan kemarin.',
    options: [
      { text: '很冷', pinyin: 'hěn lěng' },
      { text: '非常冷', pinyin: 'fēicháng lěng' },
      { text: '冷', pinyin: 'lěng' },
      { text: '最冷', pinyin: 'zuì lěng' }
    ],
    correctIndex: 2,
    explanation: 'Dalam pola perbandingan 比 (bǐ), kata sifat tidak boleh didahului kata keterangan derajat seperti 很 (hěn) atau 非常 (fēicháng). Perbedaan derajat kecil diletakkan setelah kata sifat: [A 比 B + Kata Sifat + 一点儿/一些]. Jadi bentuk yang benar adalah "冷一点儿".'
  },
  {
    type: 'Tata Bahasa · 了 / 过',
    sentenceChinese: '中国菜我以前 ____，味道很好。',
    sentencePinyin: 'Zhōngguó cài wǒ yǐqián ____, wèidào hěn hǎo.',
    fullSentenceSpeech: '中国菜我以前吃过，味道很好。',
    translation: 'Masakan Tiongkok sebelumnya sudah pernah saya makan, rasanya sangat enak.',
    options: [
      { text: '在吃', pinyin: 'zài chī' },
      { text: '吃过', pinyin: 'chī guò' },
      { text: '要吃', pinyin: 'yào chī' },
      { text: '吃着', pinyin: 'chī zhe' }
    ],
    correctIndex: 1,
    explanation: 'Kata "以前" (sebelumnya/dulu) menunjukkan pengalaman masa lampau. Partikel aspek "过" (guò) digunakan khusus untuk menyatakan bahwa seseorang pernah melakukan atau mengalami suatu hal.'
  },
  {
    type: 'Tata Bahasa · 正在',
    sentenceChinese: '我进房间的时候，他正在 ____ 作业呢。',
    sentencePinyin: 'Wǒ jìn fángjiān de shíhou, tā zhèngzài ____ zuòyè ne.',
    fullSentenceSpeech: '我进房间的时候，他正在写作业呢。',
    translation: 'Saat saya masuk ke kamar, dia sedang mengerjakan tugas PR.',
    options: [
      { text: '买', pinyin: 'mǎi' },
      { text: '写', pinyin: 'xiě' },
      { text: '送', pinyin: 'sòng' },
      { text: '等', pinyin: 'děng' }
    ],
    correctIndex: 1,
    explanation: 'Kolokasi yang tepat untuk 作业 (tugas/pekerjaan rumah) adalah kata kerja 写 (menulis/mengerjakan) atau 做. "正在 ... 呢" menandakan aksi yang sedang berlangsung.'
  }
];

export const sampleQuestions = quizQuestions;
