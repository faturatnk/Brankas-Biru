import { createWorker, PSM } from 'tesseract.js';
import { DocCategory } from '../types/vault';

export interface OCRReadResult {
  rawText: string;
  suggestedTitle?: string;
  suggestedCategory?: DocCategory;
  suggestedNumber?: string;
  suggestedExpiry?: string;
}

export function parseIndonesianDocMetadata(text: string): OCRReadResult {
  const clean = text.replace(/\s+/g, ' ').trim();
  const upper = clean.toUpperCase();

  let suggestedTitle: string | undefined;
  let suggestedCategory: DocCategory | undefined;

  if (
    upper.includes('KARTU TANDA PENDUDUK') ||
    upper.includes('NIK') ||
    upper.includes('PROVINSI')
  ) {
    suggestedTitle = 'e-KTP';
    suggestedCategory = 'identitas';
  } else if (upper.includes('KARTU KELUARGA')) {
    suggestedTitle = 'Kartu Keluarga (KK)';
    suggestedCategory = 'keluarga';
  } else if (upper.includes('SURAT IZIN MENGEMUDI') || upper.includes('SIM')) {
    suggestedTitle = 'SIM';
    suggestedCategory = 'kendaraan';
  } else if (
    upper.includes('IJAZAH') ||
    upper.includes('SEKOLAH') ||
    upper.includes('UNIVERSITAS')
  ) {
    suggestedTitle = 'Ijazah';
    suggestedCategory = 'pendidikan';
  } else if (upper.includes('AKTA KELAHIRAN') || upper.includes('CATATAN SIPIL')) {
    suggestedTitle = 'Akta Kelahiran';
    suggestedCategory = 'keluarga';
  } else if (upper.includes('NPWP') || upper.includes('PAJAK')) {
    suggestedTitle = 'NPWP';
    suggestedCategory = 'keuangan';
  } else if (
    upper.includes('PASPOR') ||
    upper.includes('PASSPORT') ||
    upper.includes('IMIGRASI')
  ) {
    suggestedTitle = 'Paspor';
    suggestedCategory = 'identitas';
  } else if (upper.includes('BPJS') || upper.includes('KESEHATAN')) {
    suggestedTitle = 'Kartu BPJS';
    suggestedCategory = 'kesehatan';
  } else if (
    upper.includes('STNK') ||
    upper.includes('BPKB') ||
    upper.includes('KENDARAAN')
  ) {
    suggestedTitle = 'STNK Kendaraan';
    suggestedCategory = 'kendaraan';
  }

  const nikMatch = clean.match(/\b\d{16}\b/);
  const npwpMatch = clean.match(/\b\d{2}\.\d{3}\.\d{3}\.\d-\d{3}\.\d{3}\b/);
  const simMatch = clean.match(/\b\d{4}-\d{4}-\d{6}\b/);
  const genericNumMatch = clean.match(/\b[A-Z]{1,3}[- ]?\d{6,12}\b/);

  const suggestedNumber =
    nikMatch?.[0] || npwpMatch?.[0] || simMatch?.[0] || genericNumMatch?.[0];

  let suggestedExpiry: string | undefined;
  const isoMatch = clean.match(/\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
  const dmyMatch = clean.match(/\b(0[1-9]|[12]\d|3[01])[-/](0[1-9]|1[0-2])[-/](20\d{2})\b/);
  if (isoMatch) {
    suggestedExpiry = isoMatch[0];
  } else if (dmyMatch) {
    suggestedExpiry = `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  }

  return {
    rawText: text.trim(),
    suggestedTitle,
    suggestedCategory,
    suggestedNumber,
    suggestedExpiry,
  };
}

export async function readDocumentOCR(
  imageDataUrl: string,
  onProgress?: (pct: number) => void
): Promise<OCRReadResult> {
  const preparedUrl = await buildCleanContrastDataUrl(imageDataUrl).catch(() => imageDataUrl);
  const worker = await createWorker('ind+eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && onProgress) {
        onProgress(Math.round((m.progress || 0) * 100));
      }
    },
  });

  try {
    const {
      data: { text },
    } = await worker.recognize(preparedUrl);
    return parseIndonesianDocMetadata(text);
  } finally {
    await worker.terminate();
  }
}

export interface KtpParsedProfile {
  fullName?: string;
  nik?: string;
  birthPlace?: string;
  birthDate?: string; // YYYY-MM-DD
  gender?: 'Laki-laki' | 'Perempuan';
  address?: string;
  rtRw?: string;
  kelDesa?: string;
  kecamatan?: string;
  kotaKab?: string;
  provinsi?: string;
  rawText: string;
}

const MONTH_MAP: Record<string, string> = {
  januari: '01',
  jan: '01',
  februari: '02',
  feb: '02',
  pebruari: '02',
  maret: '03',
  mar: '03',
  april: '04',
  apr: '04',
  mei: '05',
  may: '05',
  juni: '06',
  jun: '06',
  juli: '07',
  jul: '07',
  agustus: '08',
  agu: '08',
  ags: '08',
  september: '09',
  sep: '09',
  oktober: '10',
  okt: '10',
  oct: '10',
  november: '11',
  nov: '11',
  nop: '11',
  desember: '12',
  des: '12',
  dec: '12',
};

const ROMAN_NUMERAL_RE =
  /^M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/i;

function formatKtpWord(word: string, preserveUpperAcronyms = true): string {
  if (!word) return word;
  const upperKeep = new Set(['RT', 'RW', 'JL', 'GG', 'KP', 'DS', 'NO', 'KM', 'DKI', 'DIY']);
  const match = word.match(/^([^A-Za-z0-9]*)([A-Za-z0-9]+)([^A-Za-z0-9]*)$/);
  if (!match) return word;

  const [, lead, core, trail] = match;
  const upperCore = core.toUpperCase();

  if (preserveUpperAcronyms && upperKeep.has(upperCore)) {
    return `${lead}${upperCore}${trail}`;
  }
  if (ROMAN_NUMERAL_RE.test(upperCore) && upperCore.length <= 4 && !/^(DI|MI|LI|CI)$/i.test(upperCore)) {
    return `${lead}${upperCore}${trail}`;
  }
  // Alphanumeric block/unit tokens like B2, 14A, RT03
  if (/\d/.test(core) && /[A-Za-z]/.test(core)) {
    return `${lead}${upperCore}${trail}`;
  }
  return `${lead}${core.charAt(0).toUpperCase()}${core.slice(1).toLowerCase()}${trail}`;
}

function toKtpTitleCase(input: string, preserveUpperAcronyms = true): string {
  return input
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((word) => {
      if (word.includes('/')) {
        return word
          .split('/')
          .map((part) => formatKtpWord(part, preserveUpperAcronyms))
          .join('/');
      }
      if (word.includes('-')) {
        return word
          .split('-')
          .map((part) => formatKtpWord(part, preserveUpperAcronyms))
          .join('-');
      }
      return formatKtpWord(word, preserveUpperAcronyms);
    })
    .join(' ');
}

function normalizeOcrDigits(input: string): string {
  return input
    .replace(/[OoDdQ]/g, '0')
    .replace(/[IilL|!]/g, '1')
    .replace(/[Zz]/g, '2')
    .replace(/[Ss]/g, '5')
    .replace(/[Gb]/g, '6')
    .replace(/[B]/g, '8')
    .replace(/[gq]/g, '9');
}

function isValidNikDateDigits(digits16: string): boolean {
  if (digits16.length !== 16) return false;
  const prov = parseInt(digits16.slice(0, 2), 10);
  if (Number.isNaN(prov) || prov < 11 || prov > 99) return false;
  const ddRaw = parseInt(digits16.slice(6, 8), 10);
  const mm = parseInt(digits16.slice(8, 10), 10);
  if (Number.isNaN(ddRaw) || Number.isNaN(mm) || mm < 1 || mm > 12) return false;
  const day = ddRaw > 40 ? ddRaw - 40 : ddRaw;
  return day >= 1 && day <= 31;
}

export function decodeIndonesianNik(nikRaw?: string): {
  birthDate?: string;
  gender?: 'Laki-laki' | 'Perempuan';
} {
  if (!nikRaw) return {};
  const digits = nikRaw.replace(/\D/g, '');
  if (digits.length !== 16) return {};
  const ddRaw = parseInt(digits.slice(6, 8), 10);
  const mm = parseInt(digits.slice(8, 10), 10);
  const yy = parseInt(digits.slice(10, 12), 10);
  if (Number.isNaN(ddRaw) || Number.isNaN(mm) || Number.isNaN(yy)) return {};
  if (mm < 1 || mm > 12) return {};

  const isFemale = ddRaw > 40;
  const day = isFemale ? ddRaw - 40 : ddRaw;
  if (day < 1 || day > 31) return {};

  const currentYy = new Date().getFullYear() % 100;
  const year = yy > currentYy ? 1900 + yy : 2000 + yy;

  return {
    gender: isFemale ? 'Perempuan' : 'Laki-laki',
    birthDate: `${year}-${String(mm).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

function parseIndoDateToIso(fragment: string): { iso?: string; matchedText?: string } {
  // 1. Numeric DD-MM-YYYY / DD/MM/YYYY / DD.MM.YYYY / DD MM YYYY with OCR digit tolerance
  const sepPattern =
    /\b([0-9OoIl|SsBb]{1,2})\s*[-/. ]\s*([0-9OoIl|SsBb]{1,2})\s*[-/. ]\s*((?:19|20|l9|2O|1g)[0-9OoIl|SsBb]{2})\b/;
  const rawSepMatch = fragment.match(sepPattern);
  if (rawSepMatch) {
    const dStr = normalizeOcrDigits(rawSepMatch[1]).replace(/\D/g, '');
    const mStr = normalizeOcrDigits(rawSepMatch[2]).replace(/\D/g, '');
    const yStr = normalizeOcrDigits(rawSepMatch[3]).replace(/\D/g, '');
    const dNum = parseInt(dStr, 10);
    const mNum = parseInt(mStr, 10);
    const yNum = parseInt(yStr, 10);
    if (dNum >= 1 && dNum <= 31 && mNum >= 1 && mNum <= 12 && yNum >= 1900 && yNum <= 2099) {
      return {
        iso: `${yNum}-${String(mNum).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`,
        matchedText: rawSepMatch[0],
      };
    }
  }

  // 2. ISO YYYY-MM-DD
  const isoMatch = fragment.match(/\b((?:19|20)\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    return { iso: isoMatch[0], matchedText: isoMatch[0] };
  }

  // 3. Text month DD Bulan YYYY
  const textMatch = fragment.match(
    /\b([0-9OoIl]{1,2})\s+([A-Za-z]+)\s+((?:19|20)[0-9OoIl]{2})\b/
  );
  if (textMatch) {
    const dNum = parseInt(normalizeOcrDigits(textMatch[1]).replace(/\D/g, ''), 10);
    const mKey = textMatch[2].toLowerCase();
    const mm = MONTH_MAP[mKey];
    const yStr = normalizeOcrDigits(textMatch[3]).replace(/\D/g, '');
    if (mm && dNum >= 1 && dNum <= 31 && yStr.length === 4) {
      return {
        iso: `${yStr}-${mm}-${String(dNum).padStart(2, '0')}`,
        matchedText: textMatch[0],
      };
    }
  }

  return {};
}

function cleanLineNoise(rawLine: string): string {
  return rawLine
    .replace(/[–—]/g, '-')
    .replace(/[|[\]{}«»~`^]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isKtpFieldLabelLine(line: string): boolean {
  return /^(?:PROVINSI|KOTA\b|KABUPATEN\b|KAB\b|N[I1l!][Kk]\b|N[ao]ma\b|Narna\b|Naina\b|Tempat|Ternpat|Tgl|Tanggal|Jenis\s*Kelamin|Gol\.?\s*Darah|Alamat|RT\s*[/\\-]?\s*RW|RT\b|Kel\s*[/\\-]?\s*Desa|Kelurahan|Desa|Kecamatan|Kecarnatan|Agama|Status\s*Perkawinan|Pekerjaan|Kewarganegaraan|Berlaku)/i.test(
    line
  );
}

function cleanNameCandidate(raw: string): string {
  const cleaned = raw
    .replace(/^[:;.\-=\s]+/, '')
    .replace(/\s+\d+$/, '')
    .replace(/[^A-Za-z\s.'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Drop lone single-letter noise at the very end unless followed by period (initial)
  return cleaned
    .split(' ')
    .filter((tok, idx, arr) => {
      if (tok.length > 1) return true;
      if (idx === arr.length - 1 && /^[a-z]$/.test(tok)) return false;
      return /[A-Za-z]/.test(tok);
    })
    .join(' ');
}

function cleanPlaceCandidate(raw: string): string {
  return raw
    .replace(/^[:;.\-=\s]+/, '')
    .replace(/[,:;.\-=\s]+$/, '')
    .replace(/[^A-Za-z\s.'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeRtRw(raw: string, fromExplicitLabel = true): string | undefined {
  const clean = raw.replace(/^[:;.\-=\s]+/, '').trim();
  if (!fromExplicitLabel) {
    const strictSlash = clean.match(
      /^([0-9OoIl|SsBbZz]{1,3})\s*[/\\]\s*([0-9OoIl|SsBbZz]{1,3})$/
    );
    if (!strictSlash) return undefined;
    const rt = normalizeOcrDigits(strictSlash[1]).replace(/\D/g, '');
    const rw = normalizeOcrDigits(strictSlash[2]).replace(/\D/g, '');
    if (rt && rw) return `${rt.padStart(3, '0')}/${rw.padStart(3, '0')}`;
    return undefined;
  }

  const slashMatch = clean.match(
    /([0-9OoIl|SsBbZzGg]{1,4})\s*[/\\|l1\-,]\s*([0-9OoIl|SsBbZzGg]{1,4})/
  );
  if (slashMatch) {
    const rt = normalizeOcrDigits(slashMatch[1]).replace(/\D/g, '').slice(-3);
    const rw = normalizeOcrDigits(slashMatch[2]).replace(/\D/g, '').slice(-3);
    if (rt && rw) {
      return `${rt.padStart(3, '0')}/${rw.padStart(3, '0')}`;
    }
  }
  const spacedMatch = clean.match(/([0-9OoIl]{3})\s+([0-9OoIl]{3})/);
  if (spacedMatch) {
    const rt = normalizeOcrDigits(spacedMatch[1]).replace(/\D/g, '');
    const rw = normalizeOcrDigits(spacedMatch[2]).replace(/\D/g, '');
    if (rt.length === 3 && rw.length === 3) return `${rt}/${rw}`;
  }
  const sixDigits = normalizeOcrDigits(clean).replace(/\D/g, '');
  if (sixDigits.length === 6) {
    return `${sixDigits.slice(0, 3)}/${sixDigits.slice(3, 6)}`;
  }
  return undefined;
}

export function parseIndonesianKtpProfile(
  rawText: string,
  fallbackDocNumber?: string
): KtpParsedProfile {
  const lines = rawText
    .split(/\r?\n/)
    .map(cleanLineNoise)
    .filter(Boolean);

  // 0. Extract Provinsi & Kota/Kabupaten from KTP header
  let provinsi: string | undefined;
  let kotaKab: string | undefined;
  for (let i = 0; i < Math.min(lines.length, 6); i++) {
    const line = lines[i];
    const provMatch = line.match(/^PROVINSI\s+([A-Za-z\s.-]{3,})$/i);
    if (provMatch && !provinsi) {
      provinsi = provMatch[1].replace(/\s+/g, ' ').trim().toUpperCase();
      continue;
    }
    const kotaMatch = line.match(
      /^((?:KOTA\s+(?:ADM\.?\s+)?|KABUPATEN\s+|KAB\.?\s+)[A-Za-z\s.-]{3,})$/i
    );
    if (kotaMatch && !kotaKab) {
      kotaKab = toKtpTitleCase(kotaMatch[1]);
      continue;
    }
    // DKI Jakarta often omits "KOTA" and prints "JAKARTA SELATAN" right under PROVINSI DKI JAKARTA
    if (
      provinsi &&
      !kotaKab &&
      !/N[I1l!][Kk]/i.test(line) &&
      /^(?:JAKARTA|ADM)/i.test(line)
    ) {
      kotaKab = toKtpTitleCase(line);
    }
  }

  // 1. Extract 16-digit NIK
  let nik: string | undefined;
  const nikCandidates: { value: string; priority: number }[] = [];

  for (const line of lines) {
    const nikLabelMatch = line.match(
      /(?:N[I1l!][Kk]|N1K|MK|NK)\s*[:;.\-=]?\s*([0-9OoDdQqIilL|!ZzSsGbB\s-]{14,28})/i
    );
    if (nikLabelMatch) {
      const normalized = normalizeOcrDigits(nikLabelMatch[1]).replace(/\D/g, '');
      if (normalized.length === 16) {
        nikCandidates.push({
          value: normalized,
          priority: isValidNikDateDigits(normalized) ? 10 : 6,
        });
      } else if (normalized.length > 16) {
        // Slide window to find valid 16-digit NIK substring
        for (let s = 0; s <= normalized.length - 16; s++) {
          const slice = normalized.slice(s, s + 16);
          if (isValidNikDateDigits(slice)) {
            nikCandidates.push({ value: slice, priority: 8 });
            break;
          }
        }
      }
    }

    // Also scan any line with 16+ digit-like tokens
    const rawDigitChunks = line.match(/[0-9OoIilL|ZzSsB\s-]{16,26}/g);
    if (rawDigitChunks) {
      for (const chunk of rawDigitChunks) {
        const normalized = normalizeOcrDigits(chunk).replace(/\D/g, '');
        if (normalized.length === 16) {
          nikCandidates.push({
            value: normalized,
            priority: isValidNikDateDigits(normalized) ? 7 : 3,
          });
        }
      }
    }
  }

  if (nikCandidates.length > 0) {
    nikCandidates.sort((a, b) => b.priority - a.priority);
    nik = nikCandidates[0].value;
  }
  if (!nik && fallbackDocNumber) {
    const fbDigits = fallbackDocNumber.replace(/\D/g, '');
    if (fbDigits.length === 16) nik = fbDigits;
  }

  const decodedNik = decodeIndonesianNik(nik);

  // 2. Full Name (supports fuzzy label & 2-line wrap before Tempat/Tgl Lahir)
  let fullName: string | undefined;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(?:Nama|Narna|Naina|Narha|Nams)(?:\s+Lengkap)?\s*[:;.\-=]?\s*(.*)$/i);
    if (m) {
      let combined = m[1] || '';
      if (i + 1 < lines.length && !isKtpFieldLabelLine(lines[i + 1])) {
        const nextClean = cleanNameCandidate(lines[i + 1]);
        if (nextClean.length >= 2 && !/\d{2}/.test(lines[i + 1])) {
          combined = `${combined} ${nextClean}`.trim();
        }
      }
      const cleaned = cleanNameCandidate(combined);
      if (cleaned.length >= 2) {
        fullName = toKtpTitleCase(cleaned, false);
        break;
      }
    }
  }

  // 3. Birth Place & Birth Date
  let birthPlace: string | undefined;
  let birthDate: string | undefined;
  for (const line of lines) {
    const ttl = line.match(
      /^(?:Tempat|Ternpat|Tarnpat|Tempal)\s*[/\\|l1,\s-]*(?:Tgl|Tg1|Tanggal|Tngl|Tgi)?\s*(?:Lahir|Lahlr|Lah1r)?\s*[:;.\-=]?\s*(.+)$/i
    );
    if (ttl && ttl[1]) {
      const val = ttl[1].trim();
      const parsedDate = parseIndoDateToIso(val);
      if (parsedDate.iso) birthDate = parsedDate.iso;

      let placeRaw = val;
      if (parsedDate.matchedText) {
        const idx = val.indexOf(parsedDate.matchedText);
        if (idx >= 0) placeRaw = val.slice(0, idx);
      } else {
        placeRaw = val.replace(/\d{2,}.*$/, '');
      }
      const cleanedPlace = cleanPlaceCandidate(placeRaw);
      if (cleanedPlace.length >= 2) {
        birthPlace = toKtpTitleCase(cleanedPlace);
      }
      break;
    }

    const tp = line.match(/^Tempat\s*Lahir\s*[:;.\-=]?\s*(.+)$/i);
    if (tp && tp[1] && !birthPlace) {
      const cleanedPlace = cleanPlaceCandidate(tp[1]);
      if (cleanedPlace.length >= 2) birthPlace = toKtpTitleCase(cleanedPlace);
    }
    const tl = line.match(/^Tanggal\s*Lahir\s*[:;.\-=]?\s*(.+)$/i);
    if (tl && tl[1] && !birthDate) {
      birthDate = parseIndoDateToIso(tl[1]).iso;
    }
  }
  if (!birthDate) {
    birthDate = decodedNik.birthDate;
  }

  // 4. Gender (strip trailing Gol. Darah before matching)
  let gender: 'Laki-laki' | 'Perempuan' | undefined;
  for (const line of lines) {
    const jk = line.match(/^(?:Jenis\s*Kelamin|Jenls\s*Kelamln|Kelamin)\s*[:;.\-=]?\s*(.+)$/i);
    if (jk && jk[1]) {
      const stripGol = jk[1].replace(/Gol\.?\s*Darah.*$/i, '').toUpperCase();
      if (
        stripGol.includes('PEREMPUAN') ||
        stripGol.includes('WANITA') ||
        /\bPRMP\b/.test(stripGol)
      ) {
        gender = 'Perempuan';
        break;
      }
      if (
        stripGol.includes('LAKI') ||
        stripGol.includes('PRIA') ||
        /LAKI[- ]?LAKI/.test(stripGol)
      ) {
        gender = 'Laki-laki';
        break;
      }
    }
  }
  if (!gender) {
    const upperAll = rawText.toUpperCase();
    if (upperAll.includes('PEREMPUAN')) gender = 'Perempuan';
    else if (upperAll.includes('LAKI-LAKI') || upperAll.includes('LAKI LAKI')) gender = 'Laki-laki';
    else gender = decodedNik.gender;
  }

  // 5. Detailed Address (Alamat + continuation + RT/RW + Kel/Desa + Kecamatan + Kota/Kab)
  let streetLine = '';
  let rtRw: string | undefined;
  let kelDesa: string | undefined;
  let kecamatan: string | undefined;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const al = line.match(/^(?:Alamat|Alarnat|Alamaf)\s*[:;.\-=]?\s*(.+)$/i);
    if (al && al[1] && !streetLine) {
      streetLine = toKtpTitleCase(al[1].replace(/^[:;.\-=\s]+/, ''));
      // Check immediate continuation line before RT/RW
      for (let j = i + 1; j < Math.min(i + 3, lines.length); j++) {
        const nextL = lines[j];
        if (isKtpFieldLabelLine(nextL) || normalizeRtRw(nextL, false)) break;
        if (nextL.length >= 3) {
          streetLine = `${streetLine} ${toKtpTitleCase(nextL)}`.trim();
        }
      }
      continue;
    }

    const rtMatch = line.match(
      /^(?:RT\s*[/\\|l1\s-]*\s*RW|RTRW|RT)\s*[:;.\-=]?\s*(.+)$/i
    );
    if (rtMatch && rtMatch[1] && !rtRw) {
      rtRw = normalizeRtRw(rtMatch[1], true);
      continue;
    }

    const kelMatch = line.match(
      /^(?:Kel\s*[/\\|l1\s-]*(?:Desa)?|Ke1\s*[/\\-]?\s*Desa|Kelurahan|Desa)\s*[:;.\-=]?\s*(.+)$/i
    );
    if (kelMatch && kelMatch[1] && !kelDesa) {
      const cleaned = kelMatch[1].replace(/^[:;.\-=\s]+/, '').trim();
      if (cleaned.length >= 2) kelDesa = toKtpTitleCase(cleaned);
      continue;
    }

    const kecMatch = line.match(
      /^(?:Kecamatan|Kecamalan|Kecarnatan|Kec\.?)\s*[:;.\-=]?\s*(.+)$/i
    );
    if (kecMatch && kecMatch[1] && !kecamatan) {
      const cleaned = kecMatch[1].replace(/^[:;.\-=\s]+/, '').trim();
      if (cleaned.length >= 2) kecamatan = toKtpTitleCase(cleaned);
    }
  }

  const addrParts: string[] = [];
  if (streetLine) addrParts.push(streetLine);
  if (rtRw) addrParts.push(`RT/RW ${rtRw}`);
  if (kelDesa) addrParts.push(`Kel. ${kelDesa}`);
  if (kecamatan) addrParts.push(`Kec. ${kecamatan}`);
  if (
    kotaKab &&
    !addrParts.some((p) => p.toLowerCase().includes(kotaKab!.toLowerCase()))
  ) {
    addrParts.push(kotaKab);
  }

  const address = addrParts.length > 0 ? addrParts.join(', ') : undefined;

  return {
    fullName,
    nik,
    birthPlace,
    birthDate,
    gender,
    address,
    rtRw,
    kelDesa,
    kecamatan,
    kotaKab,
    provinsi,
    rawText: rawText.trim(),
  };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar KTP'));
    img.src = src;
  });
}

function applyUnsharpMask(gray: Uint8ClampedArray, w: number, h: number, amount = 0.35): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        out[idx] = gray[idx];
        continue;
      }
      const blur =
        (gray[idx - w] + gray[idx + w] + gray[idx - 1] + gray[idx + 1]) * 0.25;
      const val = gray[idx] + amount * (gray[idx] - blur);
      out[idx] = val < 0 ? 0 : val > 255 ? 255 : Math.round(val);
    }
  }
  return out;
}

interface PreprocessOptions {
  cropLeftRatio?: number;
  cropTopRatio?: number;
  rotationDeg?: 0 | 90 | 270;
  mode: 'clean-red' | 'adaptive-ktp';
  targetMaxDim?: number;
}

function renderEnhancedKtpCanvas(
  img: HTMLImageElement,
  opts: PreprocessOptions
): string {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const rot = opts.rotationDeg || 0;

  const baseW = rot === 90 || rot === 270 ? srcH : srcW;
  const baseH = rot === 90 || rot === 270 ? srcW : srcH;

  const cropW = Math.max(1, Math.round(baseW * (opts.cropLeftRatio ?? 1)));
  const cropH = Math.max(1, Math.round(baseH * (opts.cropTopRatio ?? 1)));

  const targetMax = opts.targetMaxDim ?? 1800;
  const maxDim = Math.max(cropW, cropH);
  const scale = maxDim < targetMax ? targetMax / maxDim : Math.min(1, 2200 / maxDim);

  const outW = Math.max(1, Math.round(cropW * scale));
  const outH = Math.max(1, Math.round(cropH * scale));

  // Step 1: draw rotated full frame onto temp canvas, then crop/scale
  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = baseW;
  rotCanvas.height = baseH;
  const rotCtx = rotCanvas.getContext('2d')!;
  rotCtx.imageSmoothingEnabled = true;
  rotCtx.imageSmoothingQuality = 'high';
  rotCtx.save();
  if (rot === 90) {
    rotCtx.translate(baseW, 0);
    rotCtx.rotate(Math.PI / 2);
  } else if (rot === 270) {
    rotCtx.translate(0, baseH);
    rotCtx.rotate(-Math.PI / 2);
  }
  rotCtx.drawImage(img, 0, 0, srcW, srcH);
  rotCtx.restore();

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(rotCanvas, 0, 0, cropW, cropH, 0, 0, outW, outH);

  const imgData = ctx.getImageData(0, 0, outW, outH);
  const data = imgData.data;
  const total = outW * outH;
  const lum = new Uint8ClampedArray(total);

  // Red-channel heavy weighting suppresses the cyan/blue e-KTP guilloche pattern!
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    lum[p] = Math.min(255, Math.round(0.72 * r + 0.23 * g + 0.05 * b));
  }

  let processed: Uint8ClampedArray;

  if (opts.mode === 'clean-red') {
    // Soft percentile contrast stretch (1st to 92nd percentile -> 0..255)
    const hist = new Uint32Array(256);
    for (let p = 0; p < total; p++) hist[lum[p]]++;
    let acc = 0;
    let low = 0;
    let high = 255;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= total * 0.015) {
        low = v;
        break;
      }
    }
    acc = 0;
    for (let v = 255; v >= 0; v--) {
      acc += hist[v];
      if (acc >= total * 0.12) {
        high = v;
        break;
      }
    }
    const span = Math.max(24, high - low);
    const stretched = new Uint8ClampedArray(total);
    for (let p = 0; p < total; p++) {
      const val = ((lum[p] - low) * 255) / span;
      stretched[p] = val < 0 ? 0 : val > 255 ? 255 : Math.round(val);
    }
    processed = applyUnsharpMask(stretched, outW, outH, 0.35);
  } else {
    // 2D Integral image for fast local adaptive e-KTP background removal
    const stride = outW + 1;
    const integral = new Float64Array(stride * (outH + 1));
    for (let y = 1; y <= outH; y++) {
      let rowSum = 0;
      const srcRowOffset = (y - 1) * outW;
      const curRow = y * stride;
      const prevRow = (y - 1) * stride;
      for (let x = 1; x <= outW; x++) {
        rowSum += lum[srcRowOffset + (x - 1)];
        integral[curRow + x] = integral[prevRow + x] + rowSum;
      }
    }

    const radius = Math.max(16, Math.round(Math.max(outW, outH) / 62));
    const adaptive = new Uint8ClampedArray(total);

    for (let y = 0; y < outH; y++) {
      const y1 = Math.max(0, y - radius);
      const y2 = Math.min(outH - 1, y + radius);
      const rowOffset = y * outW;
      const iY1 = y1 * stride;
      const iY2 = (y2 + 1) * stride;

      for (let x = 0; x < outW; x++) {
        const x1 = Math.max(0, x - radius);
        const x2 = Math.min(outW - 1, x + radius);
        const area = (x2 - x1 + 1) * (y2 - y1 + 1);
        const sum =
          integral[iY2 + (x2 + 1)] -
          integral[iY1 + (x2 + 1)] -
          integral[iY2 + x1] +
          integral[iY1 + x1];
        const localMean = sum / area;
        const diff = localMean - lum[rowOffset + x];

        // Pixels brighter or nearly equal to local background -> pure white
        // Pixels darker than local background -> smoothly stretched dark ink
        if (diff <= 6) {
          adaptive[rowOffset + x] = 255;
        } else {
          const val = 255 - (diff - 6) * 8.5;
          adaptive[rowOffset + x] = val < 0 ? 0 : Math.round(val);
        }
      }
    }
    processed = applyUnsharpMask(adaptive, outW, outH, 0.3);
  }

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const v = processed[p];
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.94);
}

async function buildCleanContrastDataUrl(imageDataUrl: string): Promise<string> {
  const img = await loadImageElement(imageDataUrl);
  return renderEnhancedKtpCanvas(img, {
    mode: 'clean-red',
    targetMaxDim: 1600,
  });
}

function scoreKtpProfile(p: KtpParsedProfile): number {
  let score = 0;
  if (p.nik && p.nik.length === 16) {
    score += isValidNikDateDigits(p.nik) ? 4 : 2;
  }
  if (p.fullName && p.fullName.length >= 3) score += 2;
  if (p.birthPlace && p.birthPlace.length >= 3) score += 1.5;
  if (p.birthDate) score += 1.5;
  if (p.gender) score += 1;
  if (p.address && p.address.length >= 8) score += 1.5;
  if (p.rtRw) score += 1;
  if (p.kelDesa) score += 1;
  if (p.kecamatan) score += 1;
  return score;
}

function isProfileComplete(p: KtpParsedProfile): boolean {
  return Boolean(
    p.nik &&
      p.nik.length === 16 &&
      isValidNikDateDigits(p.nik) &&
      p.fullName &&
      p.birthPlace &&
      p.birthDate &&
      p.gender &&
      p.address &&
      p.rtRw &&
      p.kelDesa &&
      p.kecamatan
  );
}

function pickCleanerString(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  // Prefer the version with more alphanumeric word characters and fewer weird single-letter fragments
  const scoreStr = (s: string) => {
    const words = s.trim().split(/\s+/);
    const singleChars = words.filter((w) => w.length === 1).length;
    return s.length - singleChars * 3;
  };
  return scoreStr(b) > scoreStr(a) ? b : a;
}

function mergeKtpProfiles(
  results: KtpParsedProfile[],
  fallbackDocNumber?: string
): KtpParsedProfile {
  if (results.length === 0) {
    return parseIndonesianKtpProfile('', fallbackDocNumber);
  }
  const sorted = [...results].sort((a, b) => scoreKtpProfile(b) - scoreKtpProfile(a));
  const best = sorted[0];

  let nik = best.nik;
  let fullName = best.fullName;
  let birthPlace = best.birthPlace;
  let birthDate = best.birthDate;
  let gender = best.gender;
  let rtRw = best.rtRw;
  let kelDesa = best.kelDesa;
  let kecamatan = best.kecamatan;
  let kotaKab = best.kotaKab;
  let provinsi = best.provinsi;
  let address = best.address;

  for (const r of sorted) {
    if ((!nik || !isValidNikDateDigits(nik)) && r.nik) {
      if (!nik || isValidNikDateDigits(r.nik)) nik = r.nik;
    }
    if (!fullName && r.fullName) fullName = r.fullName;
    else if (fullName && r.fullName) {
      // If both have names, prefer higher-scored pass unless clearly truncated
      if (r.fullName.length > fullName.length + 3 && scoreKtpProfile(r) >= scoreKtpProfile(best) - 1) {
        fullName = pickCleanerString(fullName, r.fullName);
      }
    }
    if (!birthPlace && r.birthPlace) birthPlace = r.birthPlace;
    if (!birthDate && r.birthDate) birthDate = r.birthDate;
    if (!gender && r.gender) gender = r.gender;
    if (!rtRw && r.rtRw) rtRw = r.rtRw;
    if (!kelDesa && r.kelDesa) kelDesa = r.kelDesa;
    if (!kecamatan && r.kecamatan) kecamatan = r.kecamatan;
    if (!kotaKab && r.kotaKab) kotaKab = r.kotaKab;
    if (!provinsi && r.provinsi) provinsi = r.provinsi;
    if (!address && r.address) address = r.address;
    else if (address && r.address && r.address.length > address.length + 6) {
      address = r.address;
    }
  }

  // Reconcile decoded NIK date/gender if missing
  const decoded = decodeIndonesianNik(nik);
  if (!birthDate) birthDate = decoded.birthDate;
  if (!gender) gender = decoded.gender;

  // Ensure structured address parts (rtRw, kelDesa, kecamatan, kotaKab) are present inside final address
  if (address) {
    const partsToEnsure: string[] = [];
    if (rtRw && !address.includes(rtRw)) partsToEnsure.push(`RT/RW ${rtRw}`);
    if (kelDesa && !address.toLowerCase().includes(kelDesa.toLowerCase())) {
      partsToEnsure.push(`Kel. ${kelDesa}`);
    }
    if (kecamatan && !address.toLowerCase().includes(kecamatan.toLowerCase())) {
      partsToEnsure.push(`Kec. ${kecamatan}`);
    }
    if (kotaKab && !address.toLowerCase().includes(kotaKab.toLowerCase())) {
      partsToEnsure.push(kotaKab);
    }
    if (partsToEnsure.length > 0) {
      address = `${address}, ${partsToEnsure.join(', ')}`;
    }
  } else {
    const fallbackParts: string[] = [];
    if (rtRw) fallbackParts.push(`RT/RW ${rtRw}`);
    if (kelDesa) fallbackParts.push(`Kel. ${kelDesa}`);
    if (kecamatan) fallbackParts.push(`Kec. ${kecamatan}`);
    if (kotaKab) fallbackParts.push(kotaKab);
    if (fallbackParts.length > 0) address = fallbackParts.join(', ');
  }

  return {
    fullName,
    nik,
    birthPlace,
    birthDate,
    gender,
    address,
    rtRw,
    kelDesa,
    kecamatan,
    kotaKab,
    provinsi,
    rawText: best.rawText,
  };
}

export async function extractKtpProfileFromImage(
  imageDataUrl: string,
  opts?: {
    existingOcrText?: string;
    fallbackDocNumber?: string;
    onProgress?: (pct: number) => void;
  }
): Promise<KtpParsedProfile> {
  const existingParsed =
    opts?.existingOcrText && opts.existingOcrText.trim().length > 15
      ? parseIndonesianKtpProfile(opts.existingOcrText, opts.fallbackDocNumber)
      : undefined;

  if (existingParsed && isProfileComplete(existingParsed)) {
    opts?.onProgress?.(100);
    return existingParsed;
  }

  const passResults: KtpParsedProfile[] = [];
  if (existingParsed) passResults.push(existingParsed);

  try {
    opts?.onProgress?.(8);
    const img = await loadImageElement(imageDataUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const isPortrait = srcH > srcW * 1.12;

    interface PassSpec {
      opts: PreprocessOptions;
      psm: PSM;
    }

    const passes: PassSpec[] = isPortrait
      ? [
          { opts: { mode: 'adaptive-ktp', rotationDeg: 270, cropLeftRatio: 0.76, cropTopRatio: 0.94 }, psm: PSM.SINGLE_BLOCK },
          { opts: { mode: 'adaptive-ktp', rotationDeg: 90, cropLeftRatio: 0.76, cropTopRatio: 0.94 }, psm: PSM.SINGLE_BLOCK },
          { opts: { mode: 'clean-red', rotationDeg: 0 }, psm: PSM.AUTO },
        ]
      : [
          { opts: { mode: 'adaptive-ktp', cropLeftRatio: 0.75, cropTopRatio: 0.94 }, psm: PSM.SINGLE_BLOCK },
          { opts: { mode: 'clean-red' }, psm: PSM.AUTO },
          { opts: { mode: 'adaptive-ktp' }, psm: PSM.SINGLE_BLOCK },
        ];

    let activePass = 0;
    const worker = await createWorker('ind+eng', 1, {
      logger: (m) => {
        if (m.status === 'recognizing text' && opts?.onProgress) {
          const basePct = 15 + activePass * 28;
          const stepPct = Math.round((m.progress || 0) * 26);
          opts.onProgress(Math.min(98, basePct + stepPct));
        }
      },
    });

    try {
      for (let i = 0; i < passes.length; i++) {
        activePass = i;
        const spec = passes[i];
        const variantUrl = renderEnhancedKtpCanvas(img, spec.opts);
        await worker.setParameters({
          tessedit_pageseg_mode: spec.psm,
        });
        const {
          data: { text },
        } = await worker.recognize(variantUrl);

        const parsed = parseIndonesianKtpProfile(text, opts?.fallbackDocNumber);
        passResults.push(parsed);

        const mergedSoFar = mergeKtpProfiles(passResults, opts?.fallbackDocNumber);
        // Early stop if we got all core KTP fields cleanly!
        if (isProfileComplete(mergedSoFar) && i >= 0) {
          break;
        }
      }
    } finally {
      await worker.terminate();
    }
  } catch {
    // Graceful offline fallback if image load or traineddata fails
  }

  opts?.onProgress?.(100);
  return mergeKtpProfiles(passResults, opts?.fallbackDocNumber);
}
