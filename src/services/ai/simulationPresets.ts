import type { LessonVocabItem } from '../../store/types';
import type { AiVisionOutput } from './wave2Types';

export interface TopicPreset {
  keywords: string[];
  grammarFocus: string;
  vocabulary: LessonVocabItem[];
  targetMandarin: string[];
}

export const TOPIC_PRESETS: TopicPreset[] = [
  {
    keywords: ['kerja', 'kantor', 'rapat', 'bisnis', 'proyek', 'klien', 'perusahaan', '会议', '工作', '公司'],
    grammarFocus:
      '<p>Pola komunikasi profesional di kantor: struktur penugasan <strong>由 + departemen/orang + 负责</strong> (menjadi tanggung jawab), instruksi sopan <strong>请准时参加……</strong>, dan pelaporan waktu <strong>在……前完成</strong>.</p>',
    vocabulary: [
      {
        hanzi: '会议',
        pinyin: 'huìyì',
        meaning: 'rapat / meeting',
        exampleHanzi: '请问，今天上午的会议几点开始？',
        examplePinyin: 'Qǐngwèn, jīntiān shàngwǔ de huìyì jǐ diǎn kāishǐ?',
        exampleMeaning: 'Permisi, rapat pagi ini dimulai pukul berapa?',
      },
      {
        hanzi: '负责',
        pinyin: 'fùzé',
        meaning: 'bertanggung jawab',
        exampleHanzi: '这个新项目由市场部负责。',
        examplePinyin: 'Zhège xīn xiàngmù yóu Shìchǎngbù fùzé.',
        exampleMeaning: 'Proyek baru ini menjadi tanggung jawab Departemen Pemasaran.',
      },
      {
        hanzi: '准时',
        pinyin: 'zhǔnshí',
        meaning: 'tepat waktu',
        exampleHanzi: '明天请大家准时到达公司。',
        examplePinyin: 'Míngtiān qǐng dàjiā zhǔnshí dàodá gōngsī.',
        exampleMeaning: 'Besok mohon semuanya tiba di kantor tepat waktu.',
      },
      {
        hanzi: '同事',
        pinyin: 'tóngshì',
        meaning: 'rekan kerja',
        exampleHanzi: '新来的同事工作非常认真。',
        examplePinyin: 'Xīn lái de tóngshì gōngzuò fēicháng rènzhēn.',
        exampleMeaning: 'Rekan kerja yang baru bekerja dengan sangat tekun.',
      },
      {
        hanzi: '出差',
        pinyin: 'chūchāi',
        meaning: 'perjalanan dinas',
        exampleHanzi: '张经理今天去北京出差了。',
        examplePinyin: 'Zhāng jīnglǐ jīntiān qù Běijīng chūchāi le.',
        exampleMeaning: 'Manajer Zhang hari ini pergi dinas ke Beijing.',
      },
    ],
    targetMandarin: [
      '请问，今天上午的会议几点开始？',
      '我已经把项目报告发送到您的邮箱里了。',
      '各位同事，请准时到三号会议室参加例会。',
    ],
  },
  {
    keywords: ['laporan', 'email', 'dokumen', 'kontrak', 'presentasi', 'surat', '报告', '邮件', '合同'],
    grammarFocus:
      '<p>Pola korespondensi bisnis menggunakan kalimat <strong>把 (bǎ)</strong>: <strong>我已经把 + dokumen + 发送给 + penerima + 了</strong> serta penekanan pemeriksaan ulang <strong>在……之前，请仔细检查</strong>.</p>',
    vocabulary: [
      {
        hanzi: '邮件',
        pinyin: 'yóujiàn',
        meaning: 'email / surat elektronik',
        exampleHanzi: '我已经把报告发送到您的邮箱里了。',
        examplePinyin: 'Wǒ yǐjīng bǎ bàogào fāsòng dào nín de yóuxiāng lǐ le.',
        exampleMeaning: 'Saya sudah mengirim laporan ke kotak masuk email Anda.',
      },
      {
        hanzi: '报告',
        pinyin: 'bàogào',
        meaning: 'laporan',
        exampleHanzi: '请您在今天下班前提交报告。',
        examplePinyin: 'Qǐng nín zài jīntiān xiàbān qián tíjiāo bàogào.',
        exampleMeaning: 'Mohon serahkan laporan sebelum jam pulang kerja hari ini.',
      },
      {
        hanzi: '合同',
        pinyin: 'hétong',
        meaning: 'kontrak kerja sama',
        exampleHanzi: '这份合作合同还需要确认两个细节。',
        examplePinyin: 'Zhè fèn hézuò hétong hái xūyào quèrèn liǎng gè xìjié.',
        exampleMeaning: 'Kontrak kerja sama ini masih perlu konfirmasi dua detail.',
      },
      {
        hanzi: '检查',
        pinyin: 'jiǎnchá',
        meaning: 'memeriksa / mengecek',
        exampleHanzi: '发送前请仔细检查报告里的数据。',
        examplePinyin: 'Fāsòng qián qǐng zǐxì jiǎnchá bàogào lǐ de shùjù.',
        exampleMeaning: 'Sebelum mengirim, periksa data di dalam laporan dengan teliti.',
      },
      {
        hanzi: '客户',
        pinyin: 'kèhù',
        meaning: 'klien / pelanggan',
        exampleHanzi: '对方客户非常认可我们的方案。',
        examplePinyin: 'Duìfāng kèhù fēicháng rènkě wǒmen de fāng’àn.',
        exampleMeaning: 'Pihak klien sangat menyetujui proposal kita.',
      },
    ],
    targetMandarin: [
      '请查收附件里的年度工作报告。',
      '我已经把合作合同发送给客户了。',
      '如果数据没有问题，我们就可以安排签约。',
    ],
  },
  {
    keywords: ['wawancara', 'kenal', 'diri', 'karir', 'lamaran', '面试', '介绍', '入职'],
    grammarFocus:
      '<p>Pola perkenalan diri profesional dalam wawancara: <strong>我有……年的工作经验</strong> (pengalaman kerja) dan penyampaian peran <strong>主要负责……方面的工作</strong>.</p>',
    vocabulary: [
      {
        hanzi: '经验',
        pinyin: 'jīngyàn',
        meaning: 'pengalaman',
        exampleHanzi: '我有三年的项目管理经验。',
        examplePinyin: 'Wǒ yǒu sān nián de xiàngmù guǎnlǐ jīngyàn.',
        exampleMeaning: 'Saya memiliki pengalaman manajemen proyek selama tiga tahun.',
      },
      {
        hanzi: '面试',
        pinyin: 'miànshì',
        meaning: 'wawancara kerja',
        exampleHanzi: '明天上午十点我有一个面试。',
        examplePinyin: 'Míngtiān shàngwǔ shí diǎn wǒ yǒu yígè miànshì.',
        exampleMeaning: 'Besok pagi pukul sepuluh saya ada wawancara kerja.',
      },
      {
        hanzi: '沟通',
        pinyin: 'gōutōng',
        meaning: 'berkomunikasi',
        exampleHanzi: '跨部门沟通对项目进度非常重要。',
        examplePinyin: 'Kuà bùmén gōutōng duì xiàngmù jìndù fēicháng zhòngyào.',
        exampleMeaning: 'Komunikasi lintas divisi sangat penting bagi kelancaran proyek.',
      },
      {
        hanzi: '合作',
        pinyin: 'hézuò',
        meaning: 'kerja sama',
        exampleHanzi: '期待今后有机会和大家一起合作。',
        examplePinyin: 'Qīdài jīnhòu yǒu jīhuì hé dàjiā yìqǐ hézuò.',
        exampleMeaning: 'Berharap ke depan ada kesempatan bekerja sama dengan Anda semua.',
      },
    ],
    targetMandarin: [
      '您好，很高兴参加今天的面试。',
      '之前我在科技公司负责客户沟通与项目管理。',
    ],
  },
];

export function matchTopicPreset(topic: string): TopicPreset {
  const lower = topic.toLowerCase();
  const matched = TOPIC_PRESETS.find((preset) =>
    preset.keywords.some((kw) => lower.includes(kw))
  );
  if (matched) return matched;
  return TOPIC_PRESETS[0];
}

export const VISION_DICTIONARY: Array<{
  keywords: string[];
  output: Omit<AiVisionOutput, 'refused' | 'confidence'>;
}> = [
  {
    keywords: ['laptop', 'komputer', 'pc', 'macbook'],
    output: {
      objectId: 'sim-laptop',
      hanzi: '电脑',
      pinyin: 'diànnǎo',
      meaningId: 'komputer / laptop kantor',
      partOfSpeech: 'kata benda',
      measureWord: '台 (tái)',
      categoryTag: 'Peralatan Kerja',
      exampleSentence: {
        hanzi: '我每天用电脑处理工作邮件和报告。',
        pinyin: 'Wǒ měitiān yòng diànnǎo chǔlǐ gōngzuò yóujiàn hé bàogào.',
        meaningId: 'Setiap hari saya memakai laptop untuk memproses email kerja dan laporan.',
      },
    },
  },
  {
    keywords: ['gelas', 'cangkir', 'cup', 'mug', 'air'],
    output: {
      objectId: 'sim-cup',
      hanzi: '杯子',
      pinyin: 'bēizi',
      meaningId: 'gelas / cangkir',
      partOfSpeech: 'kata benda',
      measureWord: '个 (gè)',
      categoryTag: 'Meja Kerja',
      exampleSentence: {
        hanzi: '办公桌上放着一个白色的杯子。',
        pinyin: 'Bàngōngzhuō shàng fàngzhe yígè báisè de bēizi.',
        meaningId: 'Di atas meja kerja terdapat sebuah cangkir berwarna putih.',
      },
    },
  },
  {
    keywords: ['buku', 'book', 'catatan', 'modul', 'agenda', 'dokumen'],
    output: {
      objectId: 'sim-book',
      hanzi: '笔记本',
      pinyin: 'bǐjìběn',
      meaningId: 'buku catatan kerja',
      partOfSpeech: 'kata benda',
      measureWord: '本 (běn)',
      categoryTag: 'Perlengkapan Rapat',
      exampleSentence: {
        hanzi: '开会时，我习惯用笔记本记录重点。',
        pinyin: 'Kāihuì shí, wǒ xíguàn yòng bǐjìběn jìlù zhòngdiǎn.',
        meaningId: 'Saat rapat, saya terbiasa mencatat poin penting di buku catatan.',
      },
    },
  },
  {
    keywords: ['kopi', 'coffee', 'espresso', 'latte'],
    output: {
      objectId: 'sim-coffee',
      hanzi: '咖啡',
      pinyin: 'kāfēi',
      meaningId: 'kopi',
      partOfSpeech: 'kata benda',
      measureWord: '杯 (bēi)',
      categoryTag: 'Minuman Kantor',
      exampleSentence: {
        hanzi: '开会前我喝了一杯黑咖啡提神。',
        pinyin: 'Kāihuì qián wǒ hēle yì bēi hēi kāfēi tíshén.',
        meaningId: 'Sebelum rapat saya minum secangkir kopi hitam agar fokus.',
      },
    },
  },
  {
    keywords: ['botol', 'bottle', 'tumbler', 'minum'],
    output: {
      objectId: 'sim-bottle',
      hanzi: '水瓶',
      pinyin: 'shuǐpíng',
      meaningId: 'botol minum',
      partOfSpeech: 'kata benda',
      measureWord: '个 (gè)',
      categoryTag: 'Meja Kerja',
      exampleSentence: {
        hanzi: '出差时别忘了带好水瓶和证件。',
        pinyin: 'Chūchāi shí bié wàng le dài hǎo shuǐpíng hé zhèngjiàn.',
        meaningId: 'Saat perjalanan dinas jangan lupa membawa botol minum dan dokumen identitas.',
      },
    },
  },
  {
    keywords: ['pulpen', 'pena', 'pensil', 'tulis'],
    output: {
      objectId: 'sim-pen',
      hanzi: '签字笔',
      pinyin: 'qiānzìbǐ',
      meaningId: 'pulpen tanda tangan',
      partOfSpeech: 'kata benda',
      measureWord: '支 (zhī)',
      categoryTag: 'Alat Tulis Kantor',
      exampleSentence: {
        hanzi: '请用这支黑笔在合同上签字。',
        pinyin: 'Qǐng yòng zhè zhī hēi bǐ zài hétong shàng qiānzì.',
        meaningId: 'Silakan gunakan pulpen hitam ini untuk menandatangani kontrak.',
      },
    },
  },
  {
    keywords: ['tas', 'ransel', 'bag', 'kerja'],
    output: {
      objectId: 'sim-bag',
      hanzi: '公文包',
      pinyin: 'gōngwénbāo',
      meaningId: 'tas kerja / tas dokumen',
      partOfSpeech: 'kata benda',
      measureWord: '个 (gè)',
      categoryTag: 'Perlengkapan Kerja',
      exampleSentence: {
        hanzi: '公文包里装着会议资料和合同。',
        pinyin: 'Gōngwénbāo lǐ zhuāngzhe huìyì zīliào hé hétong.',
        meaningId: 'Di dalam tas kerja terdapat berkas rapat dan dokumen kontrak.',
      },
    },
  },
];
