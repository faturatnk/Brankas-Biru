export type DocCategory =
  | 'identitas'
  | 'keluarga'
  | 'pendidikan'
  | 'keuangan'
  | 'kendaraan'
  | 'kesehatan'
  | 'properti'
  | 'lainnya';

export interface VaultDocument {
  id: string;
  title: string;
  category: DocCategory;
  docNumber: string;
  ownerId: string;
  pages: string[]; // Base64 data URLs (image/jpeg or image/png)
  mimeType: string;
  fileSizeBytes: number;
  expiryDate?: string; // YYYY-MM-DD
  notes?: string;
  ocrText?: string;
  isPinnedWidget?: boolean;
  isEmergency?: boolean;
  isFavorite?: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface FamilyMember {
  id: string;
  name: string;
  relation: string;
  color: string;
}

export interface PackageRequirement {
  id: string;
  label: string;
  category: DocCategory;
  docId?: string;
}

export interface DocumentPackage {
  id: string;
  title: string;
  description: string;
  iconKey: string;
  requirements: PackageRequirement[];
  isCustom?: boolean;
  createdAt: string;
}

export interface WidgetConfig {
  id: string;
  type: 'pinned_docs' | 'expiry_radar' | 'quick_stats' | 'family_switch';
  title: string;
  description: string;
  enabled: boolean;
}

export interface UserProfile {
  nickname: string;
  fullName: string;
  nik: string;
  birthPlace?: string;
  birthDate?: string; // YYYY-MM-DD
  birthPlaceDate: string;
  gender?: 'Laki-laki' | 'Perempuan' | '';
  address: string;
  phone: string;
  email: string;
  lastEducation?: string;
}

export type ThemeMode = 'auto' | 'light' | 'dark';
export type ResolvedLanguage = 'id' | 'en';
export type LanguagePreference = 'system' | 'id' | 'en';
export type AppLanguage = ResolvedLanguage;

export function resolveSystemLanguage(): ResolvedLanguage {
  if (typeof navigator === 'undefined') return 'id';
  const candidates = [
    ...(Array.isArray(navigator.languages) ? navigator.languages : []),
    navigator.language,
  ].filter(Boolean);
  for (const code of candidates) {
    const norm = code.toLowerCase();
    if (norm.startsWith('id') || norm.startsWith('in')) return 'id';
    if (norm.startsWith('en')) return 'en';
  }
  return 'id';
}

export function resolveAppLanguage(pref?: LanguagePreference | string | null): ResolvedLanguage {
  if (pref === 'en') return 'en';
  if (pref === 'id') return 'id';
  return resolveSystemLanguage();
}

export interface VaultSettings {
  theme: ThemeMode;
  language: LanguagePreference;
  pinEnabled: boolean;
  biometricEnabled: boolean;
  biometricAutoPrompt?: boolean;
  biometricIconPreference?: 'auto' | 'fingerprint' | 'face';
  autoLockMinutes: number;
  askScanType: boolean;
  smartCamera: boolean;
  emergencyEnabled: boolean;
  lastBackupAt?: string;
  tourCompleted?: boolean;
}

export interface CustomReminder {
  id: string;
  title: string;
  dueDate: string;
  docId?: string;
  completed: boolean;
}

export type ActiveTab = 'beranda' | 'brankas' | 'paket' | 'pengingat' | 'pengaturan';

export const CATEGORY_LABELS: Record<DocCategory, { id: string; en: string; color: string }> = {
  identitas: { id: 'Identitas', en: 'Identity', color: 'text-sky-600 dark:text-sky-400' },
  keluarga: { id: 'Keluarga', en: 'Family', color: 'text-blue-600 dark:text-blue-400' },
  pendidikan: { id: 'Pendidikan', en: 'Education', color: 'text-indigo-600 dark:text-indigo-400' },
  keuangan: { id: 'Keuangan', en: 'Finance', color: 'text-cyan-600 dark:text-cyan-400' },
  kendaraan: { id: 'Kendaraan', en: 'Vehicle', color: 'text-slate-700 dark:text-slate-300' },
  kesehatan: { id: 'Kesehatan', en: 'Health', color: 'text-teal-600 dark:text-teal-400' },
  properti: { id: 'Properti', en: 'Property', color: 'text-amber-700 dark:text-amber-400' },
  lainnya: { id: 'Lainnya', en: 'Others', color: 'text-slate-600 dark:text-slate-400' },
};
