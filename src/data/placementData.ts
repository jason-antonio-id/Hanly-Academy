export interface PlacementQuestion {
  id: string;
  hskTier: number;
  prompt: string;
  hanzi: string;
  pinyin: string;
  options: { text: string; pinyin?: string }[];
  correctIndex: number;
}

export const HSK_PLACEMENT_QUESTIONS: PlacementQuestion[] = [
  {
    id: 'plc-1',
    hskTier: 1,
    prompt: 'Apa arti dari ungkapan sapaan berikut?',
    hanzi: '你好，请问你叫什么名字？',
    pinyin: 'Nǐ hǎo, qǐngwèn nǐ jiào shénme míngzi?',
    options: [
      { text: 'Halo, permisi siapa nama Anda?' },
      { text: 'Selamat tinggal, sampai jumpa besok.' },
      { text: 'Terima kasih banyak atas bantuannya.' },
      { text: 'Maaf, saya tidak mengerti.' },
    ],
    correctIndex: 0,
  },
  {
    id: 'plc-2',
    hskTier: 1,
    prompt: 'Pilih arti kata yang tepat untuk kalimat ini:',
    hanzi: '我每天早上七点去学校学习汉语。',
    pinyin: 'Wǒ měitiān zǎoshang qī diǎn qù xuéxiào xuéxí Hànyǔ.',
    options: [
      { text: 'Saya pulang ke rumah pukul tujuh malam.' },
      { text: 'Setiap pagi pukul tujuh saya pergi ke sekolah belajar Mandarin.' },
      { text: 'Kemarin saya makan malam bersama teman sekolah.' },
      { text: 'Besok pagi saya libur tidak pergi ke kampus.' },
    ],
    correctIndex: 1,
  },
  {
    id: 'plc-3',
    hskTier: 2,
    prompt: 'Lengkapi kalimat berikut dengan kata yang paling tepat:',
    hanzi: '今天的天气比昨天 ______ 得多。',
    pinyin: 'Jīntiān de tiānqì bǐ zuótiān ______ de duō.',
    options: [
      { text: '暖和', pinyin: 'nuǎnhuo' },
      { text: '刚才', pinyin: 'gāngcái' },
      { text: '因为', pinyin: 'yīnwèi' },
      { text: '准备', pinyin: 'zhǔnbèi' },
    ],
    correctIndex: 0,
  },
  {
    id: 'plc-4',
    hskTier: 2,
    prompt: 'Makna kalimat berikut dalam bahasa Indonesia adalah:',
    hanzi: '我已经学了半年中文了，但是说得还不够流利。',
    pinyin: 'Wǒ yǐjīng xuéle bànnián Zhōngwén le, dànshì shuō de hái bùgòu liúlì.',
    options: [
      { text: 'Saya baru mulai mendaftar kelas Mandarin hari ini.' },
      { text: 'Saya sudah belajar Mandarin setengah tahun, tetapi bicaranya belum cukup lancar.' },
      { text: 'Saya sangat fasih berbicara Mandarin dalam setengah tahun.' },
      { text: 'Bahasa Mandarin terlalu mudah untuk dipelajari.' },
    ],
    correctIndex: 1,
  },
  {
    id: 'plc-5',
    hskTier: 3,
    prompt: 'Pilih kata penghubung yang tepat untuk kalimat ini:',
    hanzi: '______ 下雨了，______ 我们还是按时出发了。',
    pinyin: '______ xiàyǔ le, ______ wǒmen háishì ànshí chūfā le.',
    options: [
      { text: '因为……所以……', pinyin: 'yīnwèi... suǒyǐ...' },
      { text: '虽然……但是……', pinyin: 'suīrán... dànshì...' },
      { text: '不但……而且……', pinyin: 'bùdàn... érqiě...' },
      { text: '只要……就……', pinyin: 'zhǐyào... jiù...' },
    ],
    correctIndex: 1,
  },
  {
    id: 'plc-6',
    hskTier: 3,
    prompt: 'Apa maksud kata 认真 dalam kalimat ini?',
    hanzi: '只要认真复习，这次考试一定能通过。',
    pinyin: 'Zhǐyào rènzhēn fùxí, zhè cì kǎoshì yīdìng néng tōngguò.',
    options: [
      { text: 'Dengan sungguh-sungguh / tekun' },
      { text: 'Dengan terburu-buru' },
      { text: 'Secara kebetulan' },
      { text: 'Tanpa persiapan' },
    ],
    correctIndex: 0,
  },
  {
    id: 'plc-7',
    hskTier: 4,
    prompt: 'Pilih kalimat yang menggunakan struktur 把 dengan benar:',
    hanzi: '请把重要资料整理好。',
    pinyin: 'Qǐng bǎ zhòngyào zīliào zhěnglǐ hǎo.',
    options: [
      { text: '请把重要的资料整理好再发给我。', pinyin: 'Qǐng bǎ zhòngyào de zīliào zhěnglǐ hǎo zài fā gěi wǒ.' },
      { text: '请把明天去图书馆看书。', pinyin: 'Qǐng bǎ míngtiān qù túshūguǎn kànshū.' },
      { text: '我把很喜欢喝茶。', pinyin: 'Wǒ bǎ hěn xǐhuan hē chá.' },
      { text: '他把高兴地笑了。', pinyin: 'Tā bǎ gāoxìng de xiào le.' },
    ],
    correctIndex: 0,
  },
  {
    id: 'plc-8',
    hskTier: 4,
    prompt: 'Apa arti ungkapan 不管……都…… pada kalimat berikut?',
    hanzi: '不管遇到什么困难，我们都要坚持下去。',
    pinyin: 'Bùguǎn yùdào shénme kùnnan, wǒmen dōu yào jiānchí xiàqù.',
    options: [
      { text: 'Tidak peduli kesulitan apa yang ditemui, kita tetap harus bertahan.' },
      { text: 'Jika tidak ada kesulitan, kita boleh beristirahat.' },
      { text: 'Karena ada kesulitan, acara ditunda.' },
      { text: 'Hanya orang tertentu yang menghadapi kesulitan.' },
    ],
    correctIndex: 0,
  },
  {
    id: 'plc-9',
    hskTier: 5,
    prompt: 'Pilih kata yang paling tepat melengkapi kalimat formal berikut:',
    hanzi: '通过这次交流活动，大家加深了对彼此文化的 ______。',
    pinyin: 'Tōngguò zhè cì jiāoliú huódòng, dàjiā jiāshēn le duì bǐcǐ wénhuà de ______.',
    options: [
      { text: '理解', pinyin: 'lǐjiě' },
      { text: '拒绝', pinyin: 'jùjué' },
      { text: '忽略', pinyin: 'hūlüè' },
      { text: '怀疑', pinyin: 'huáiyí' },
    ],
    correctIndex: 0,
  },
  {
    id: 'plc-10',
    hskTier: 5,
    prompt: 'Makna terdekat dari idiom 一举两得 adalah:',
    hanzi: '一举两得',
    pinyin: 'yī jǔ liǎng dé',
    options: [
      { text: 'Sekali mendayung, dua tiga pulau terlampaui' },
      { text: 'Gagal berulang kali sebelum berhasil' },
      { text: 'Berbicara tanpa berpikir panjang' },
      { text: 'Menunda pekerjaan sampai terlambat' },
    ],
    correctIndex: 0,
  },
];
