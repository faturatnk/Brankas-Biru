import { DocumentPackage, FamilyMember, UserProfile, VaultDocument, VaultSettings, WidgetConfig } from '../types/vault';

// Generates crisp, high-resolution realistic Indonesian sample document canvases locally offline
function renderDocumentCanvas(opts: {
  width: number;
  height: number;
  bgTop: string;
  bgBottom: string;
  headerTitle: string;
  headerSub: string;
  accentColor: string;
  fields: { label: string; value: string }[];
  hasPhoto?: boolean;
  badgeText?: string;
}): string {
  const canvas = document.createElement('canvas');
  canvas.width = opts.width;
  canvas.height = opts.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, opts.width, opts.height);
  grad.addColorStop(0, opts.bgTop);
  grad.addColorStop(1, opts.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, opts.width, opts.height);

  // Subtle geometric guilloche pattern
  ctx.strokeStyle = 'rgba(15, 65, 130, 0.05)';
  ctx.lineWidth = 1.5;
  for (let i = -opts.height; i < opts.width + opts.height; i += 28) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + opts.height * 0.6, opts.height);
    ctx.stroke();
  }

  // Border frame
  ctx.strokeStyle = opts.accentColor;
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, opts.width - 36, opts.height - 36);

  // Header band
  ctx.fillStyle = opts.accentColor;
  ctx.fillRect(18, 18, opts.width - 36, 76);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(opts.headerTitle, opts.width / 2, 52);

  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(opts.headerSub, opts.width / 2, 76);

  // Photo box if card
  const contentStartX = 42;
  const maxTextWidth = opts.hasPhoto ? opts.width - 230 : opts.width - 84;

  if (opts.hasPhoto) {
    const px = opts.width - 172;
    const py = 120;
    const pw = 128;
    const ph = 160;
    ctx.fillStyle = '#B91C1C';
    ctx.fillRect(px, py, pw, ph);
    // Stylized silhouette
    ctx.fillStyle = '#FCA5A5';
    ctx.beginPath();
    ctx.arc(px + pw / 2, py + 58, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(px + pw / 2, py + 136, 42, 34, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, pw, ph);
  }

  // Fields
  ctx.textAlign = 'left';
  let y = 132;
  const lineStep = opts.height > 700 ? 48 : 34;

  for (const field of opts.fields) {
    ctx.fillStyle = '#475569';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(field.label, contentStartX, y);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(field.value.slice(0, maxTextWidth > 500 ? 48 : 34), contentStartX + (opts.width > 800 ? 190 : 155), y);
    y += lineStep;
  }

  // Official stamp seal
  if (opts.badgeText) {
    ctx.save();
    ctx.translate(opts.width - 110, opts.height - 76);
    ctx.rotate(-0.12);
    ctx.strokeStyle = 'rgba(10, 88, 202, 0.35)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(10, 88, 202, 0.45)';
    ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(opts.badgeText, 0, 4);
    ctx.restore();
  }

  // Footer micro note
  ctx.fillStyle = '#64748B';
  ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Arsip Digital Terenkripsi · BrankasBiru Offline', 42, opts.height - 32);

  return canvas.toDataURL('image/jpeg', 0.9);
}

export function createInitialSeedData(): {
  profile: UserProfile;
  settings: VaultSettings;
  members: FamilyMember[];
  widgets: WidgetConfig[];
  documents: VaultDocument[];
  packages: DocumentPackage[];
} {
  const now = new Date();
  const daysFromNow = (d: number) => {
    const dt = new Date(now.getTime() + d * 86400_000);
    return dt.toISOString().split('T')[0];
  };

  const ktpImg = renderDocumentCanvas({
    width: 856,
    height: 540,
    bgTop: '#DBEAFE',
    bgBottom: '#EFF6FF',
    headerTitle: 'PROVINSI JAWA BARAT',
    headerSub: 'KOTA BANDUNG · KARTU TANDA PENDUDUK',
    accentColor: '#0A58CA',
    hasPhoto: true,
    badgeText: 'TERVERIFIKASI',
    fields: [
      { label: 'NIK', value: '3273011405990004' },
      { label: 'Nama', value: 'FATUR RIZKY PRATAMA' },
      { label: 'Tempat/Tgl Lahir', value: 'BANDUNG, 14-05-1999' },
      { label: 'Jenis Kelamin', value: 'LAKI-LAKI' },
      { label: 'Alamat', value: 'JL. MERDEKA NO. 42, BANDUNG' },
      { label: 'Pekerjaan', value: 'KARYAWAN SWASTA' },
      { label: 'Berlaku Hingga', value: 'SEUMUR HIDUP' },
    ],
  });

  const kkImg = renderDocumentCanvas({
    width: 1000,
    height: 700,
    bgTop: '#E0F2FE',
    bgBottom: '#F8FAFC',
    headerTitle: 'KARTU KELUARGA',
    headerSub: 'REPUBLIK INDONESIA · NO. 3273011208180012',
    accentColor: '#0369A1',
    badgeText: 'DUKCAPIL',
    fields: [
      { label: 'No. Kartu Keluarga', value: '3273011208180012' },
      { label: 'Kepala Keluarga', value: 'FATUR RIZKY PRATAMA' },
      { label: 'Alamat', value: 'JL. MERDEKA NO. 42 RT 003/007' },
      { label: 'Kecamatan', value: 'SUMUR BANDUNG' },
      { label: 'Kabupaten/Kota', value: 'KOTA BANDUNG' },
      { label: 'Provinsi', value: 'JAWA BARAT' },
      { label: 'Jumlah Anggota', value: '2 ORANG' },
      { label: 'Dikeluarkan Tgl', value: '18-09-2022' },
    ],
  });

  const ijazahImg = renderDocumentCanvas({
    width: 820,
    height: 1080,
    bgTop: '#F0F9FF',
    bgBottom: '#FFFFFF',
    headerTitle: 'IJAZAH SEKOLAH MENENGAH KEJURUAN',
    headerSub: 'PROGRAM KEAHLIAN REKAYASA PERANGKAT LUNAK',
    accentColor: '#1E40AF',
    badgeText: 'DIKBUD RI',
    fields: [
      { label: 'Nomor Seri', value: 'DN-02 Mk 0841920' },
      { label: 'Nama Pemilik', value: 'FATUR RIZKY PRATAMA' },
      { label: 'Tempat/Tgl Lahir', value: 'BANDUNG, 14 MEI 1999' },
      { label: 'NISN', value: '0094817263' },
      { label: 'Sekolah Asal', value: 'SMK NEGERI 4 BANDUNG' },
      { label: 'Tahun Lulus', value: '2017' },
      { label: 'Status', value: 'LULUS DENGAN PREDIKAT BAIK' },
    ],
  });

  const simImg = renderDocumentCanvas({
    width: 856,
    height: 540,
    bgTop: '#EFF6FF',
    bgBottom: '#DBEAFE',
    headerTitle: 'SURAT IZIN MENGEMUDI (SIM A)',
    headerSub: 'KEPOLISIAN NEGARA REPUBLIK INDONESIA',
    accentColor: '#1D4ED8',
    hasPhoto: true,
    badgeText: 'POLRI',
    fields: [
      { label: 'Nomor SIM', value: '9905-3273-004192' },
      { label: 'Nama', value: 'FATUR RIZKY PRATAMA' },
      { label: 'Alamat', value: 'JL. MERDEKA NO. 42, BANDUNG' },
      { label: 'Golongan', value: 'A (KENDARAAN PENUMPANG)' },
      { label: 'Berlaku s/d', value: daysFromNow(22) },
    ],
  });

  const aktaImg = renderDocumentCanvas({
    width: 820,
    height: 1080,
    bgTop: '#F8FAFC',
    bgBottom: '#EFF6FF',
    headerTitle: 'KUTIPAN AKTA KELAHIRAN',
    headerSub: 'PENCATATAN SIPIL WARGA NEGARA INDONESIA',
    accentColor: '#0284C7',
    badgeText: 'CATATAN SIPIL',
    fields: [
      { label: 'Nomor Akta', value: '3273-LU-14051999-0082' },
      { label: 'Nama Anak', value: 'FATUR RIZKY PRATAMA' },
      { label: 'Tempat Lahir', value: 'BANDUNG' },
      { label: 'Tanggal Lahir', value: '14 MEI 1999' },
      { label: 'Anak Ke', value: 'PERTAMA (LAKI-LAKI)' },
      { label: 'Tanggal Terbit', value: '25 MEI 1999' },
    ],
  });

  const todayIso = now.toISOString();

  const documents: VaultDocument[] = [
    {
      id: 'doc-ktp-fatur',
      title: 'e-KTP Fatur',
      category: 'identitas',
      docNumber: '3273011405990004',
      ownerId: 'member-fatur',
      pages: [ktpImg],
      mimeType: 'image/jpeg',
      fileSizeBytes: Math.round(ktpImg.length * 0.75),
      notes: 'KTP Elektronik utama untuk verifikasi identitas & administrasi.',
      ocrText:
        'PROVINSI JAWA BARAT\nKOTA BANDUNG\nNIK : 3273011405990004\nNama : FATUR RIZKY PRATAMA\nTempat/Tgl Lahir : BANDUNG, 14-05-1999\nJenis Kelamin : LAKI-LAKI\nAlamat : JL. MERDEKA NO. 42, SUMUR BANDUNG, KOTA BANDUNG\nPekerjaan : KARYAWAN SWASTA\nBerlaku Hingga : SEUMUR HIDUP',
      isPinnedWidget: true,
      isEmergency: true,
      createdAt: todayIso,
      updatedAt: todayIso,
    },
    {
      id: 'doc-kk-fatur',
      title: 'Kartu Keluarga (KK)',
      category: 'keluarga',
      docNumber: '3273011208180012',
      ownerId: 'member-fatur',
      pages: [kkImg],
      mimeType: 'image/jpeg',
      fileSizeBytes: Math.round(kkImg.length * 0.75),
      notes: 'Kartu Keluarga terbaru terbitan 2022.',
      isPinnedWidget: true,
      isEmergency: false,
      createdAt: todayIso,
      updatedAt: todayIso,
    },
    {
      id: 'doc-ijazah-smk',
      title: 'Ijazah SMK_Depan',
      category: 'pendidikan',
      docNumber: 'DN-02 Mk 0841920',
      ownerId: 'member-fatur',
      pages: [ijazahImg],
      mimeType: 'image/jpeg',
      fileSizeBytes: Math.round(ijazahImg.length * 0.75),
      notes: 'Ijazah asli SMK Negeri 4 Bandung jurusan RPL.',
      isPinnedWidget: false,
      isEmergency: false,
      createdAt: todayIso,
      updatedAt: todayIso,
    },
    {
      id: 'doc-sim-a',
      title: 'SIM A Fatur',
      category: 'kendaraan',
      docNumber: '9905-3273-004192',
      ownerId: 'member-fatur',
      pages: [simImg],
      mimeType: 'image/jpeg',
      fileSizeBytes: Math.round(simImg.length * 0.75),
      expiryDate: daysFromNow(22),
      notes: 'Segera perpanjang di Satpas terdekat sebelum masa berlaku habis.',
      isPinnedWidget: true,
      isEmergency: true,
      createdAt: todayIso,
      updatedAt: todayIso,
    },
    {
      id: 'doc-akta-lahir',
      title: 'Akta Kelahiran',
      category: 'keluarga',
      docNumber: '3273-LU-14051999-0082',
      ownerId: 'member-fatur',
      pages: [aktaImg],
      mimeType: 'image/jpeg',
      fileSizeBytes: Math.round(aktaImg.length * 0.75),
      notes: 'Kutipan akta kelahiran asli.',
      isPinnedWidget: false,
      isEmergency: false,
      createdAt: todayIso,
      updatedAt: todayIso,
    },
  ];

  const packages: DocumentPackage[] = [
    {
      id: 'pkg-cpns',
      title: 'Daftar CPNS',
      description: '6 berkas · Berkas unggahan pendaftaran CPNS, satu file per syarat.',
      iconKey: 'building',
      createdAt: todayIso,
      requirements: [
        { id: 'r1', label: 'KTP Elektronik', category: 'identitas', docId: 'doc-ktp-fatur' },
        { id: 'r2', label: 'Kartu Keluarga', category: 'keluarga', docId: 'doc-kk-fatur' },
        { id: 'r3', label: 'Ijazah Terakhir', category: 'pendidikan', docId: 'doc-ijazah-smk' },
        { id: 'r4', label: 'Transkrip Nilai', category: 'pendidikan' },
        { id: 'r5', label: 'Akta Kelahiran', category: 'keluarga', docId: 'doc-akta-lahir' },
        { id: 'r6', label: 'Pas Foto Latar Merah', category: 'identitas' },
      ],
    },
    {
      id: 'pkg-kuliah',
      title: 'Daftar Kuliah',
      description: '6 berkas · Berkas pendaftaran perguruan tinggi.',
      iconKey: 'flask',
      createdAt: todayIso,
      requirements: [
        { id: 'k1', label: 'KTP / Kartu Pelajar', category: 'identitas', docId: 'doc-ktp-fatur' },
        { id: 'k2', label: 'Kartu Keluarga', category: 'keluarga', docId: 'doc-kk-fatur' },
        { id: 'k3', label: 'Ijazah / SKL', category: 'pendidikan', docId: 'doc-ijazah-smk' },
        { id: 'k4', label: 'Akta Kelahiran', category: 'keluarga', docId: 'doc-akta-lahir' },
        { id: 'k5', label: 'Rapor Semester 1–5', category: 'pendidikan' },
        { id: 'k6', label: 'Pas Foto 3x4', category: 'identitas' },
      ],
    },
    {
      id: 'pkg-ppdb',
      title: 'Daftar Sekolah/PPDB',
      description: '6 berkas · Berkas pendaftaran sekolah anak.',
      iconKey: 'book',
      createdAt: todayIso,
      requirements: [
        { id: 'p1', label: 'Kartu Keluarga', category: 'keluarga', docId: 'doc-kk-fatur' },
        { id: 'p2', label: 'Akta Kelahiran', category: 'keluarga', docId: 'doc-akta-lahir' },
        { id: 'p3', label: 'KTP Orang Tua', category: 'identitas', docId: 'doc-ktp-fatur' },
        { id: 'p4', label: 'Ijazah Sebelumnya', category: 'pendidikan', docId: 'doc-ijazah-smk' },
        { id: 'p5', label: 'Kartu Imunisasi / KIA', category: 'kesehatan' },
        { id: 'p6', label: 'Surat Keterangan Domisili', category: 'lainnya' },
      ],
    },
    {
      id: 'pkg-kerja',
      title: 'Lamaran Kerja',
      description: '6 berkas · Berkas umum untuk melamar kerja.',
      iconKey: 'briefcase',
      createdAt: todayIso,
      requirements: [
        { id: 'w1', label: 'CV / Daftar Riwayat Hidup', category: 'lainnya' },
        { id: 'w2', label: 'KTP', category: 'identitas', docId: 'doc-ktp-fatur' },
        { id: 'w3', label: 'Ijazah Terakhir', category: 'pendidikan', docId: 'doc-ijazah-smk' },
        { id: 'w4', label: 'SIM / Identitas Pendukung', category: 'kendaraan', docId: 'doc-sim-a' },
        { id: 'w5', label: 'NPWP', category: 'keuangan' },
        { id: 'w6', label: 'SKCK', category: 'identitas' },
      ],
    },
    {
      id: 'pkg-kpr',
      title: 'Pengajuan KPR/Kredit',
      description: '5 berkas · Berkas pengajuan kredit atau KPR ke bank.',
      iconKey: 'home',
      createdAt: todayIso,
      requirements: [
        { id: 'b1', label: 'KTP Pemohon', category: 'identitas', docId: 'doc-ktp-fatur' },
        { id: 'b2', label: 'Kartu Keluarga', category: 'keluarga', docId: 'doc-kk-fatur' },
        { id: 'b3', label: 'NPWP Pribadi', category: 'keuangan' },
        { id: 'b4', label: 'Slip Gaji 3 Bulan', category: 'keuangan' },
        { id: 'b5', label: 'Rekening Koran', category: 'keuangan' },
      ],
    },
  ];

  const profile: UserProfile = {
    nickname: 'Fatur',
    fullName: 'Fatur Rizky Pratama',
    nik: '3273011405990004',
    birthPlace: 'Bandung',
    birthDate: '1999-05-14',
    birthPlaceDate: 'Bandung, 14 Mei 1999',
    gender: 'Laki-laki',
    address: 'Jl. Merdeka No. 42, Sumur Bandung, Kota Bandung',
    phone: '0812-3456-7890',
    email: 'fatur.rizky@contoh.id',
    lastEducation: 'D4 / S1',
  };

  const settings: VaultSettings = {
    theme: 'light',
    language: 'system',
    pinEnabled: true,
    biometricEnabled: true,
    autoLockMinutes: 5,
    askScanType: true,
    smartCamera: true,
    emergencyEnabled: true,
    tourCompleted: false,
  };

  const members: FamilyMember[] = [
    { id: 'member-fatur', name: 'Fatur', relation: 'Pemilik Utama', color: '#0A58CA' },
  ];

  const widgets: WidgetConfig[] = [
    {
      id: 'w-pinned',
      type: 'pinned_docs',
      title: 'Dokumen Sematan Cepat',
      description: 'Akses 1-tap ke KTP, KK, atau SIM favorit langsung di Beranda.',
      enabled: true,
    },
    {
      id: 'w-expiry',
      type: 'expiry_radar',
      title: 'Radar Masa Berlaku',
      description: 'Pantau dokumen yang akan kedaluwarsa dalam 30 hari ke depan.',
      enabled: true,
    },
    {
      id: 'w-family',
      type: 'family_switch',
      title: 'Brankas Anggota',
      description: 'Filter dokumen berdasarkan anggota keluarga secara cepat.',
      enabled: true,
    },
  ];

  return { profile, settings, members, widgets, documents, packages };
}
