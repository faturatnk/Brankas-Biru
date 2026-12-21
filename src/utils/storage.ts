import {
  CustomReminder,
  DocumentPackage,
  FamilyMember,
  UserProfile,
  VaultDocument,
  VaultSettings,
  WidgetConfig,
} from '../types/vault';
import {
  decryptJSON,
  deriveVaultKey,
  EncryptedPayload,
  encryptJSON,
  generateMasterKeyBytes,
  generateSaltBase64,
  hashPinVerifier,
  importMasterKey,
} from './crypto';
import {
  authenticateDeviceBiometric,
  BiometricActionResult,
  BiometricEnrollmentRecord,
  BiometricMethod,
  clearNativeBiometricSecret,
  enrollDeviceBiometric,
} from './biometric';
import { createInitialSeedData } from './sampleDocs';

const DB_NAME = 'brankasbiru_vault_db';
const DB_VERSION = 1;
const STORE_META = 'meta';
const STORE_DOCS = 'encrypted_docs';
const LOCAL_UNLOCK_SECRET = 'brankasbiru-unlocked-device-key-v1';

export const SECURITY_QUESTION_PRESETS = [
  'Apa nama kota kelahiran Anda?',
  'Apa nama hewan peliharaan pertama Anda?',
  'Apa nama sekolah dasar (SD) Anda?',
  'Apa makanan favorit masa kecil Anda?',
  'Apa nama jalan tempat tinggal pertama Anda?',
];

export interface VaultMetaRecord {
  id: 'vault_config';
  salt: string;
  pinHash: string;
  isDefaultPin: boolean;
  hasPinConfigured: boolean;
  // Wrapped master key payloads
  wrappedKeyByPin?: EncryptedPayload;
  wrappedKeyByRecovery?: EncryptedPayload;
  wrappedKeyLocal?: EncryptedPayload;
  wrappedKeyByBiometric?: EncryptedPayload;
  biometricSalt?: string;
  biometric?: BiometricEnrollmentRecord;
  // Unique security question for PIN reset
  securityQuestion: string;
  recoverySalt: string;
  securityAnswerHash: string;
  isDefaultSecurityAnswer: boolean;
  // User & Vault state
  profile: UserProfile;
  settings: VaultSettings;
  members: FamilyMember[];
  widgets: WidgetConfig[];
  packages: DocumentPackage[];
  reminders: CustomReminder[];
  signatureDataUrl?: string;
  onboardingCompleted?: boolean;
}

export interface StoredEncryptedDoc {
  id: string;
  payload: EncryptedPayload;
  emergencyTitle?: string;
  emergencyDocNumber?: string;
  emergencyPage?: string;
}

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_DOCS)) {
        db.createObjectStore(STORE_DOCS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        cachedDbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        cachedDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedDbPromise = null;
      reject(req.error);
    };
  });
  return cachedDbPromise;
}

async function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut<T>(storeName: string, value: T): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbClear(storeName: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function normalizeAnswer(answer: string): string {
  return answer.trim().toLowerCase().replace(/\s+/g, ' ');
}

async function decryptAllDocs(key: CryptoKey): Promise<VaultDocument[]> {
  const encryptedRecords = await idbGetAll<StoredEncryptedDoc>(STORE_DOCS);
  if (encryptedRecords.length === 0) return [];
  const results = await Promise.all(
    encryptedRecords.map(async (record) => {
      try {
        return await decryptJSON<VaultDocument>(record.payload, key);
      } catch {
        return null;
      }
    })
  );
  return results.filter((d): d is VaultDocument => d !== null);
}

export async function ensureVaultInitialized(): Promise<VaultMetaRecord> {
  const existing = await idbGet<VaultMetaRecord>(STORE_META, 'vault_config');
  if (existing) {
    // Ensure newer properties have defaults for existing installs
    let dirty = false;
    if (existing.settings.pinEnabled === undefined) {
      existing.settings.pinEnabled = true;
      dirty = true;
    }
    if (existing.hasPinConfigured === undefined) {
      existing.hasPinConfigured = Boolean(existing.pinHash);
      dirty = true;
    }
    if (existing.settings.biometricEnabled && !existing.biometric) {
      existing.settings.biometricEnabled = false;
      dirty = true;
    }
    if (existing.settings.biometricAutoPrompt === undefined) {
      existing.settings.biometricAutoPrompt = true;
      dirty = true;
    }
    if (!existing.securityQuestion) {
      existing.securityQuestion = SECURITY_QUESTION_PRESETS[0];
      existing.recoverySalt = generateSaltBase64();
      existing.securityAnswerHash = await hashPinVerifier('bandung', existing.recoverySalt);
      existing.isDefaultSecurityAnswer = true;
      dirty = true;
    }
    if (existing.onboardingCompleted === undefined) {
      const isUncustomizedDefault =
        existing.isDefaultPin &&
        (!existing.profile.nickname || existing.profile.nickname === 'Fatur') &&
        !existing.settings.tourCompleted;
      existing.onboardingCompleted = !isUncustomizedDefault;
      dirty = true;
    }
    if (
      !existing.onboardingCompleted &&
      existing.isDefaultPin &&
      (!existing.profile.nickname || existing.profile.nickname === 'Fatur') &&
      !existing.settings.tourCompleted
    ) {
      if (existing.settings.theme === 'auto') {
        existing.settings.theme = 'light';
        dirty = true;
      }
      if (existing.settings.language === 'id') {
        existing.settings.language = 'system';
        dirty = true;
      }
    }
    if (dirty) {
      await saveVaultMeta(existing);
    }
    return existing;
  }

  const defaultPin = '123456';
  const defaultAnswer = 'bandung';
  const salt = generateSaltBase64();
  const recoverySalt = generateSaltBase64();

  const [pinHash, securityAnswerHash, masterKeyB64, pinWrapKey, recoveryWrapKey] = await Promise.all([
    hashPinVerifier(defaultPin, salt),
    hashPinVerifier(defaultAnswer, recoverySalt),
    generateMasterKeyBytes(),
    deriveVaultKey(defaultPin, salt),
    deriveVaultKey(defaultAnswer, recoverySalt),
  ]);

  const [masterKey, wrappedKeyByPin, wrappedKeyByRecovery] = await Promise.all([
    importMasterKey(masterKeyB64),
    encryptJSON({ masterKeyB64 }, pinWrapKey),
    encryptJSON({ masterKeyB64 }, recoveryWrapKey),
  ]);

  const seed = createInitialSeedData();

  const meta: VaultMetaRecord = {
    id: 'vault_config',
    salt,
    pinHash,
    isDefaultPin: true,
    hasPinConfigured: true,
    wrappedKeyByPin,
    wrappedKeyByRecovery,
    securityQuestion: SECURITY_QUESTION_PRESETS[0],
    recoverySalt,
    securityAnswerHash,
    isDefaultSecurityAnswer: true,
    profile: seed.profile,
    settings: seed.settings,
    members: seed.members,
    widgets: seed.widgets,
    packages: seed.packages,
    reminders: [],
    onboardingCompleted: false,
  };

  await idbPut(STORE_META, meta);
  await Promise.all(
    seed.documents.map((doc) =>
      saveEncryptedDocument(doc, masterKey, meta.settings.emergencyEnabled)
    )
  );

  return meta;
}

export async function verifyAndUnlockVault(pin: string): Promise<{
  key: CryptoKey;
  masterKeyB64: string;
  meta: VaultMetaRecord;
  documents: VaultDocument[];
} | null> {
  const meta = await ensureVaultInitialized();
  const candidateHash = await hashPinVerifier(pin, meta.salt);
  if (candidateHash !== meta.pinHash) {
    return null;
  }

  const pinWrapKey = await deriveVaultKey(pin, meta.salt);

  // Backward-compatible migration if older vault lacked wrappedKeyByPin
  if (!meta.wrappedKeyByPin) {
    const docs = await decryptAllDocs(pinWrapKey);
    const masterKeyB64 = await generateMasterKeyBytes();
    const masterKey = await importMasterKey(masterKeyB64);
    const wrappedKeyByPin = await encryptJSON({ masterKeyB64 }, pinWrapKey);
    const recKey = await deriveVaultKey('bandung', meta.recoverySalt);
    const wrappedKeyByRecovery = await encryptJSON({ masterKeyB64 }, recKey);

    const upgradedMeta: VaultMetaRecord = {
      ...meta,
      wrappedKeyByPin,
      wrappedKeyByRecovery,
    };
    await saveVaultMeta(upgradedMeta);
    await idbClear(STORE_DOCS);
    await Promise.all(
      docs.map((d) => saveEncryptedDocument(d, masterKey, upgradedMeta.settings.emergencyEnabled))
    );
    return { key: masterKey, masterKeyB64, meta: upgradedMeta, documents: docs };
  }

  const { masterKeyB64 } = await decryptJSON<{ masterKeyB64: string }>(
    meta.wrappedKeyByPin,
    pinWrapKey
  );
  const masterKey = await importMasterKey(masterKeyB64);
  const documents = await decryptAllDocs(masterKey);

  return { key: masterKey, masterKeyB64, meta, documents };
}

export async function unlockWithoutPin(): Promise<{
  key: CryptoKey;
  masterKeyB64: string;
  meta: VaultMetaRecord;
  documents: VaultDocument[];
} | null> {
  const meta = await ensureVaultInitialized();
  if (meta.settings.pinEnabled || !meta.wrappedKeyLocal) {
    return null;
  }
  const localWrapKey = await deriveVaultKey(LOCAL_UNLOCK_SECRET, meta.salt);
  const { masterKeyB64 } = await decryptJSON<{ masterKeyB64: string }>(
    meta.wrappedKeyLocal,
    localWrapKey
  );
  const masterKey = await importMasterKey(masterKeyB64);
  const documents = await decryptAllDocs(masterKey);
  return { key: masterKey, masterKeyB64, meta, documents };
}

export async function completeOnboardingSetup(opts: {
  nickname: string;
  fullName?: string;
  customPin?: string | null;
}): Promise<{
  key: CryptoKey;
  masterKeyB64: string;
  meta: VaultMetaRecord;
  documents: VaultDocument[];
}> {
  const initialMeta = await ensureVaultInitialized();
  const unlocked = initialMeta.settings.pinEnabled
    ? (await verifyAndUnlockVault('123456')) || (await unlockWithoutPin())
    : await unlockWithoutPin();

  if (!unlocked) {
    throw new Error('Tidak dapat membuka brankas awal.');
  }

  const trimmedNick = opts.nickname.trim() || 'Pengguna';
  const trimmedFull = opts.fullName?.trim() || trimmedNick;

  const updatedMembers: FamilyMember[] =
    unlocked.meta.members.length > 0
      ? unlocked.meta.members.map((m, idx) =>
          idx === 0 && (m.id === 'member-fatur' || m.id === 'member-primary')
            ? { ...m, name: trimmedNick }
            : m
        )
      : [{ id: 'member-primary', name: trimmedNick, relation: 'Pemilik Utama', color: '#0A58CA' }];

  let nextMeta: VaultMetaRecord = {
    ...unlocked.meta,
    profile: {
      ...unlocked.meta.profile,
      nickname: trimmedNick,
      fullName: trimmedFull,
    },
    members: updatedMembers,
    settings: {
      ...unlocked.meta.settings,
      tourCompleted: true,
    },
    onboardingCompleted: true,
  };

  if (opts.customPin && /^\d{6}$/.test(opts.customPin)) {
    const res = await changeVaultPin(opts.customPin, unlocked.masterKeyB64, nextMeta);
    nextMeta = res.newMeta;
  } else {
    nextMeta = await togglePinProtection(false, unlocked.masterKeyB64, nextMeta, true);
  }

  return {
    key: unlocked.key,
    masterKeyB64: unlocked.masterKeyB64,
    meta: nextMeta,
    documents: unlocked.documents,
  };
}

export async function saveEncryptedDocument(
  doc: VaultDocument,
  key: CryptoKey,
  emergencyEnabled: boolean
): Promise<void> {
  const payload = await encryptJSON(doc, key);
  const record: StoredEncryptedDoc = {
    id: doc.id,
    payload,
    ...(emergencyEnabled && doc.isEmergency && !doc.deletedAt
      ? {
          emergencyTitle: doc.title,
          emergencyDocNumber: doc.docNumber,
          emergencyPage: doc.pages[0],
        }
      : {}),
  };
  await idbPut(STORE_DOCS, record);
}

export async function removeEncryptedDocument(id: string): Promise<void> {
  await idbDelete(STORE_DOCS, id);
}

export async function saveVaultMeta(meta: VaultMetaRecord): Promise<void> {
  await idbPut(STORE_META, meta);
}

export async function changeVaultPin(
  newPin: string,
  masterKeyB64: string,
  meta: VaultMetaRecord
): Promise<{ newMeta: VaultMetaRecord }> {
  const newSalt = generateSaltBase64();
  const newPinHash = await hashPinVerifier(newPin, newSalt);
  const pinWrapKey = await deriveVaultKey(newPin, newSalt);
  const wrappedKeyByPin = await encryptJSON({ masterKeyB64 }, pinWrapKey);

  const newMeta: VaultMetaRecord = {
    ...meta,
    salt: newSalt,
    pinHash: newPinHash,
    isDefaultPin: false,
    hasPinConfigured: true,
    wrappedKeyByPin,
    wrappedKeyLocal: undefined,
    settings: {
      ...meta.settings,
      pinEnabled: true,
    },
  };
  await saveVaultMeta(newMeta);
  return { newMeta };
}

export async function togglePinProtection(
  enabled: boolean,
  masterKeyB64: string,
  meta: VaultMetaRecord,
  removePinCompletely = false
): Promise<VaultMetaRecord> {
  if (!enabled) {
    const localWrapKey = await deriveVaultKey(LOCAL_UNLOCK_SECRET, meta.salt);
    const wrappedKeyLocal = await encryptJSON({ masterKeyB64 }, localWrapKey);
    const nextMeta: VaultMetaRecord = {
      ...meta,
      wrappedKeyLocal,
      ...(removePinCompletely
        ? {
            pinHash: '',
            wrappedKeyByPin: undefined,
            wrappedKeyByBiometric: undefined,
            biometricSalt: undefined,
            biometric: undefined,
            hasPinConfigured: false,
            isDefaultPin: false,
          }
        : {}),
      settings: {
        ...meta.settings,
        pinEnabled: false,
        ...(removePinCompletely ? { biometricEnabled: false } : {}),
      },
    };
    if (removePinCompletely) {
      await clearNativeBiometricSecret();
    }
    await saveVaultMeta(nextMeta);
    return nextMeta;
  }

  // Re-enable existing configured PIN
  const nextMeta: VaultMetaRecord = {
    ...meta,
    wrappedKeyLocal: undefined,
    settings: {
      ...meta.settings,
      pinEnabled: true,
    },
  };
  await saveVaultMeta(nextMeta);
  return nextMeta;
}

export async function updateSecurityQuestion(
  question: string,
  answer: string,
  masterKeyB64: string,
  meta: VaultMetaRecord
): Promise<VaultMetaRecord> {
  const normalized = normalizeAnswer(answer);
  const recoverySalt = generateSaltBase64();
  const securityAnswerHash = await hashPinVerifier(normalized, recoverySalt);
  const recWrapKey = await deriveVaultKey(normalized, recoverySalt);
  const wrappedKeyByRecovery = await encryptJSON({ masterKeyB64 }, recWrapKey);

  const nextMeta: VaultMetaRecord = {
    ...meta,
    securityQuestion: question.trim(),
    recoverySalt,
    securityAnswerHash,
    wrappedKeyByRecovery,
    isDefaultSecurityAnswer: false,
  };
  await saveVaultMeta(nextMeta);
  return nextMeta;
}

export async function resetPinWithSecurityAnswer(
  answer: string,
  newPin: string
): Promise<{
  key: CryptoKey;
  masterKeyB64: string;
  meta: VaultMetaRecord;
  documents: VaultDocument[];
} | null> {
  const meta = await ensureVaultInitialized();
  const normalized = normalizeAnswer(answer);
  const candidateHash = await hashPinVerifier(normalized, meta.recoverySalt);
  if (candidateHash !== meta.securityAnswerHash || !meta.wrappedKeyByRecovery) {
    return null;
  }

  const recWrapKey = await deriveVaultKey(normalized, meta.recoverySalt);
  const { masterKeyB64 } = await decryptJSON<{ masterKeyB64: string }>(
    meta.wrappedKeyByRecovery,
    recWrapKey
  );
  const masterKey = await importMasterKey(masterKeyB64);
  const { newMeta } = await changeVaultPin(newPin, masterKeyB64, meta);
  const documents = await decryptAllDocs(masterKey);

  return { key: masterKey, masterKeyB64, meta: newMeta, documents };
}

export async function enableVaultBiometric(opts: {
  masterKeyB64: string;
  meta: VaultMetaRecord;
  lang: 'id' | 'en';
  preferredMethod?: BiometricMethod;
}): Promise<BiometricActionResult<VaultMetaRecord>> {
  const { masterKeyB64, meta, lang, preferredMethod } = opts;
  const enrollRes = await enrollDeviceBiometric({
    masterKeyB64,
    nickname: meta.profile.nickname,
    lang,
    preferredMethod,
  });

  if (!enrollRes.ok || !enrollRes.data) {
    return {
      ok: false,
      cancelled: enrollRes.cancelled,
      errorCode: enrollRes.errorCode,
      message: enrollRes.message,
    };
  }

  const { record, wrapSecret } = enrollRes.data;
  let biometricSalt: string | undefined;
  let wrappedKeyByBiometric: EncryptedPayload | undefined;

  if (record.mode !== 'android-keystore') {
    if (!wrapSecret) {
      return {
        ok: false,
        errorCode: 'failed',
        message:
          lang === 'id'
            ? 'Gagal menyiapkan kunci enkripsi biometrik.'
            : 'Failed to prepare biometric encryption key.',
      };
    }
    biometricSalt = generateSaltBase64();
    const bioWrapKey = await deriveVaultKey(wrapSecret, biometricSalt);
    wrappedKeyByBiometric = await encryptJSON({ masterKeyB64 }, bioWrapKey);
  } else {
    // Native Android stores masterKeyB64 encrypted inside hardware Android Keystore
    biometricSalt = undefined;
    wrappedKeyByBiometric = undefined;
  }

  const nextMeta: VaultMetaRecord = {
    ...meta,
    biometric: record,
    biometricSalt,
    wrappedKeyByBiometric,
    settings: {
      ...meta.settings,
      biometricEnabled: true,
      biometricAutoPrompt: meta.settings.biometricAutoPrompt ?? true,
    },
  };
  await saveVaultMeta(nextMeta);
  return { ok: true, data: nextMeta };
}

export async function disableVaultBiometric(meta: VaultMetaRecord): Promise<VaultMetaRecord> {
  await clearNativeBiometricSecret();
  const nextMeta: VaultMetaRecord = {
    ...meta,
    biometric: undefined,
    biometricSalt: undefined,
    wrappedKeyByBiometric: undefined,
    settings: {
      ...meta.settings,
      biometricEnabled: false,
    },
  };
  await saveVaultMeta(nextMeta);
  return nextMeta;
}

export async function unlockVaultWithBiometric(lang: 'id' | 'en'): Promise<
  BiometricActionResult<{
    key: CryptoKey;
    masterKeyB64: string;
    meta: VaultMetaRecord;
    documents: VaultDocument[];
  }>
> {
  const meta = await ensureVaultInitialized();
  if (!meta.settings.biometricEnabled || !meta.biometric) {
    return {
      ok: false,
      errorCode: 'not_enrolled',
      message:
        lang === 'id'
          ? 'Biometrik belum diaktifkan di perangkat ini. Masuk dengan PIN.'
          : 'Biometrics not enabled on this device. Unlock with PIN.',
    };
  }

  const authRes = await authenticateDeviceBiometric({
    record: meta.biometric,
    lang,
    titleId: 'Buka BrankasBiru',
    titleEn: 'Unlock BrankasBiru',
    subtitleId: `Gunakan ${meta.biometric.label} untuk membuka brankas`,
    subtitleEn: `Use ${meta.biometric.label} to unlock vault`,
  });

  if (!authRes.ok || !authRes.data) {
    if (authRes.errorCode === 'key_invalidated') {
      await disableVaultBiometric(meta);
    }
    return {
      ok: false,
      cancelled: authRes.cancelled,
      errorCode: authRes.errorCode,
      message: authRes.message,
    };
  }

  try {
    let masterKeyB64 = authRes.data.masterKeyB64 || '';
    if (meta.biometric.mode !== 'android-keystore') {
      if (!authRes.data.wrapSecret || !meta.biometricSalt || !meta.wrappedKeyByBiometric) {
        await disableVaultBiometric(meta);
        return {
          ok: false,
          errorCode: 'key_invalidated',
          message:
            lang === 'id'
              ? 'Kunci biometrik tidak valid. Masuk dengan PIN lalu aktifkan ulang.'
              : 'Biometric key invalid. Unlock with PIN and re-enable.',
        };
      }
      const bioWrapKey = await deriveVaultKey(authRes.data.wrapSecret, meta.biometricSalt);
      const unwrapped = await decryptJSON<{ masterKeyB64: string }>(
        meta.wrappedKeyByBiometric,
        bioWrapKey
      );
      masterKeyB64 = unwrapped.masterKeyB64;
    }

    if (!masterKeyB64) {
      await disableVaultBiometric(meta);
      return {
        ok: false,
        errorCode: 'key_invalidated',
        message:
          lang === 'id'
            ? 'Kunci brankas tidak ditemukan. Masuk dengan PIN lalu aktifkan ulang.'
            : 'Vault key missing. Unlock with PIN and re-enable.',
      };
    }

    const masterKey = await importMasterKey(masterKeyB64);
    const documents = await decryptAllDocs(masterKey);
    return {
      ok: true,
      data: { key: masterKey, masterKeyB64, meta, documents },
    };
  } catch {
    await disableVaultBiometric(meta);
    return {
      ok: false,
      errorCode: 'key_invalidated',
      message:
        lang === 'id'
          ? 'Gagal mendekripsi dengan biometrik. Masuk dengan PIN lalu aktifkan ulang.'
          : 'Failed to decrypt with biometrics. Unlock with PIN and re-enable.',
    };
  }
}

export async function testVaultBiometric(
  meta: VaultMetaRecord,
  lang: 'id' | 'en'
): Promise<BiometricActionResult<void>> {
  if (!meta.biometric) {
    return {
      ok: false,
      errorCode: 'not_enrolled',
      message:
        lang === 'id' ? 'Biometrik belum diaktifkan.' : 'Biometrics not enabled yet.',
    };
  }
  const res = await authenticateDeviceBiometric({
    record: meta.biometric,
    lang,
    titleId: 'Uji Biometrik BrankasBiru',
    titleEn: 'Test BrankasBiru Biometrics',
    subtitleId: `Konfirmasi ${meta.biometric.label} Anda berfungsi normal`,
    subtitleEn: `Confirm your ${meta.biometric.label} works properly`,
  });
  if (!res.ok) {
    return {
      ok: false,
      cancelled: res.cancelled,
      errorCode: res.errorCode,
      message: res.message,
    };
  }
  return { ok: true };
}

export async function getEmergencyDocsSnapshot(): Promise<
  { id: string; title: string; docNumber: string; page: string }[]
> {
  const meta = await idbGet<VaultMetaRecord>(STORE_META, 'vault_config');
  if (!meta?.settings.emergencyEnabled) return [];
  const all = await idbGetAll<StoredEncryptedDoc>(STORE_DOCS);
  return all
    .filter((d) => d.emergencyTitle && d.emergencyPage)
    .map((d) => ({
      id: d.id,
      title: d.emergencyTitle!,
      docNumber: d.emergencyDocNumber || '',
      page: d.emergencyPage!,
    }));
}

const BACKUP_FORMAT_V1 = 'BRANKASBIRU_ENCRYPTED_BACKUP_V1';
const REMINDER_INTERVAL_KEY = 'brankasbiru_reminder_intervals';

interface ReminderIntervalBackup {
  day30: boolean;
  day7: boolean;
  day1: boolean;
  day0: boolean;
}

interface BackupSafeSettings {
  theme?: VaultSettings['theme'];
  language?: VaultSettings['language'];
  autoLockMinutes?: number;
  askScanType?: boolean;
  smartCamera?: boolean;
  emergencyEnabled?: boolean;
  tourCompleted?: boolean;
}

export interface RestoreBackupSummary {
  docCount: number;
  activeDocCount: number;
  trashedDocCount: number;
  memberCount: number;
  packageCount: number;
  reminderCount: number;
  hasSignature: boolean;
  hasSettings: boolean;
  hasReminderIntervals: boolean;
}

function isValidReminderIntervalBackup(val: unknown): val is ReminderIntervalBackup {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const obj = val as Record<string, unknown>;
  return (
    typeof obj.day30 === 'boolean' &&
    typeof obj.day7 === 'boolean' &&
    typeof obj.day1 === 'boolean' &&
    typeof obj.day0 === 'boolean'
  );
}

function stripBomAndTrim(text: string): string {
  return text.replace(/^\uFEFF/, '').trim();
}

export function inspectBackupFileText(fileText: string): { valid: boolean; reason?: string } {
  const cleaned = stripBomAndTrim(fileText);
  if (!cleaned) {
    return { valid: false, reason: 'File kosong.' };
  }
  try {
    const parsed = JSON.parse(cleaned) as Partial<{
      format: string;
      salt: string;
      payload: Partial<EncryptedPayload>;
    }>;
    if (parsed.format !== BACKUP_FORMAT_V1) {
      return {
        valid: false,
        reason: 'Format file bukan backup BrankasBiru (.brankas).',
      };
    }
    if (
      typeof parsed.salt !== 'string' ||
      !parsed.salt ||
      typeof parsed.payload?.iv !== 'string' ||
      !parsed.payload.iv ||
      typeof parsed.payload?.ciphertext !== 'string' ||
      !parsed.payload.ciphertext
    ) {
      return {
        valid: false,
        reason: 'Isi file backup tidak lengkap atau rusak.',
      };
    }
    return { valid: true };
  } catch {
    return {
      valid: false,
      reason: 'File tidak dapat dibaca sebagai backup valid.',
    };
  }
}

export async function exportEncryptedBackup(
  meta: VaultMetaRecord,
  documents: VaultDocument[],
  backupPassword: string
): Promise<Blob> {
  const cleanPassword = backupPassword.trim();
  if (cleanPassword.length < 4) {
    throw new Error('Kata sandi backup minimal 4 karakter.');
  }

  let reminderIntervals: ReminderIntervalBackup | undefined;
  try {
    const raw = localStorage.getItem(REMINDER_INTERVAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (isValidReminderIntervalBackup(parsed)) {
        reminderIntervals = parsed;
      }
    }
  } catch {
    // ignore localStorage read issues
  }

  // Export all user preference settings except device-bound PIN/biometric flags
  const settings: BackupSafeSettings = {
    theme: meta.settings.theme,
    language: meta.settings.language,
    autoLockMinutes: meta.settings.autoLockMinutes,
    askScanType: meta.settings.askScanType,
    smartCamera: meta.settings.smartCamera,
    emergencyEnabled: meta.settings.emergencyEnabled,
    tourCompleted: meta.settings.tourCompleted,
  };

  const salt = generateSaltBase64();
  const key = await deriveVaultKey(cleanPassword, salt);
  const payload = await encryptJSON(
    {
      version: 2,
      exportedAt: new Date().toISOString(),
      profile: meta.profile,
      settings,
      members: meta.members,
      packages: meta.packages,
      widgets: meta.widgets,
      reminders: meta.reminders,
      signatureDataUrl: meta.signatureDataUrl,
      reminderIntervals,
      onboardingCompleted: meta.onboardingCompleted,
      documents,
    },
    key
  );
  const wrapper = {
    format: BACKUP_FORMAT_V1,
    salt,
    payload,
  };
  return new Blob([JSON.stringify(wrapper)], { type: 'application/octet-stream' });
}

export async function restoreEncryptedBackup(
  fileText: string,
  backupPassword: string,
  currentKey: CryptoKey,
  currentMeta: VaultMetaRecord
): Promise<{
  meta: VaultMetaRecord;
  documents: VaultDocument[];
  summary: RestoreBackupSummary;
}> {
  const cleaned = stripBomAndTrim(fileText);
  if (!cleaned) {
    throw new Error('File backup kosong.');
  }

  let parsed: {
    format?: string;
    salt?: string;
    payload?: EncryptedPayload;
  };
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('File tidak dapat dibaca. Pastikan memilih file .brankas yang valid.');
  }

  if (parsed.format !== BACKUP_FORMAT_V1) {
    throw new Error('Format file backup tidak dikenali. Pilih file .brankas dari BrankasBiru.');
  }
  if (
    typeof parsed.salt !== 'string' ||
    !parsed.salt ||
    typeof parsed.payload?.iv !== 'string' ||
    !parsed.payload.iv ||
    typeof parsed.payload?.ciphertext !== 'string' ||
    !parsed.payload.ciphertext
  ) {
    throw new Error('Isi file backup tidak lengkap atau rusak.');
  }

  type DecryptedBackupPayload = {
    profile?: Partial<UserProfile>;
    settings?: BackupSafeSettings;
    members?: FamilyMember[];
    packages?: DocumentPackage[];
    widgets?: WidgetConfig[];
    reminders?: CustomReminder[];
    signatureDataUrl?: string;
    reminderIntervals?: unknown;
    onboardingCompleted?: boolean;
    documents?: VaultDocument[];
  };

  const trimmedPassword = backupPassword.trim();
  const candidates =
    trimmedPassword && trimmedPassword !== backupPassword
      ? [backupPassword, trimmedPassword]
      : [backupPassword];

  let lastDecryptErr: unknown = null;
  let successPayload: DecryptedBackupPayload | null = null;
  for (const pwd of candidates) {
    if (!pwd) continue;
    try {
      const backupKey = await deriveVaultKey(pwd, parsed.salt);
      successPayload = await decryptJSON<DecryptedBackupPayload>(parsed.payload, backupKey);
      break;
    } catch (err) {
      lastDecryptErr = err;
    }
  }

  if (!successPayload) {
    if (lastDecryptErr instanceof SyntaxError) {
      throw new Error('Isi data di dalam file backup rusak.');
    }
    throw new Error('Kata sandi backup salah.');
  }
  const decrypted = successPayload;

  if (!Array.isArray(decrypted.documents)) {
    throw new Error('Data dokumen di dalam file backup tidak valid.');
  }

  const nowIso = new Date().toISOString();
  const normalizedDocs: VaultDocument[] = decrypted.documents
    .filter((d): d is VaultDocument => Boolean(d && typeof d === 'object' && typeof d.id === 'string' && d.id))
    .map((doc) => ({
      ...doc,
      title: typeof doc.title === 'string' && doc.title.trim() ? doc.title : 'Dokumen',
      category: doc.category || 'lainnya',
      ownerId: doc.ownerId || 'utama',
      mimeType: doc.mimeType || 'image/jpeg',
      pages: Array.isArray(doc.pages) ? doc.pages : [],
      fileSizeBytes: typeof doc.fileSizeBytes === 'number' ? doc.fileSizeBytes : 0,
      docNumber: typeof doc.docNumber === 'string' ? doc.docNumber : '',
      createdAt: doc.createdAt || nowIso,
      updatedAt: doc.updatedAt || nowIso,
    }));

  const restoredSettings: VaultSettings = { ...currentMeta.settings };
  let hasSettings = false;
  if (decrypted.settings && typeof decrypted.settings === 'object') {
    const s = decrypted.settings;
    if (s.theme === 'auto' || s.theme === 'light' || s.theme === 'dark') {
      restoredSettings.theme = s.theme;
      hasSettings = true;
    }
    if (s.language === 'system' || s.language === 'id' || s.language === 'en') {
      restoredSettings.language = s.language;
      hasSettings = true;
    }
    if (typeof s.autoLockMinutes === 'number' && Number.isFinite(s.autoLockMinutes)) {
      restoredSettings.autoLockMinutes = s.autoLockMinutes;
      hasSettings = true;
    }
    if (typeof s.askScanType === 'boolean') {
      restoredSettings.askScanType = s.askScanType;
      hasSettings = true;
    }
    if (typeof s.smartCamera === 'boolean') {
      restoredSettings.smartCamera = s.smartCamera;
      hasSettings = true;
    }
    if (typeof s.emergencyEnabled === 'boolean') {
      restoredSettings.emergencyEnabled = s.emergencyEnabled;
      hasSettings = true;
    }
    if (typeof s.tourCompleted === 'boolean') {
      restoredSettings.tourCompleted = s.tourCompleted;
    }
  }
  restoredSettings.lastBackupAt = nowIso;

  const restoredProfile: UserProfile =
    decrypted.profile && typeof decrypted.profile === 'object'
      ? {
          nickname: decrypted.profile.nickname ?? currentMeta.profile.nickname,
          fullName: decrypted.profile.fullName ?? '',
          nik: decrypted.profile.nik ?? '',
          birthPlace: decrypted.profile.birthPlace ?? '',
          birthDate: decrypted.profile.birthDate ?? '',
          birthPlaceDate: decrypted.profile.birthPlaceDate ?? '',
          gender: decrypted.profile.gender ?? '',
          address: decrypted.profile.address ?? '',
          phone: decrypted.profile.phone ?? '',
          email: decrypted.profile.email ?? '',
          lastEducation: decrypted.profile.lastEducation ?? '',
        }
      : currentMeta.profile;

  const restoredMembers = Array.isArray(decrypted.members)
    ? decrypted.members
    : currentMeta.members;
  const restoredPackages = Array.isArray(decrypted.packages)
    ? decrypted.packages
    : currentMeta.packages;
  const restoredWidgets = Array.isArray(decrypted.widgets)
    ? decrypted.widgets
    : currentMeta.widgets;
  const restoredReminders = Array.isArray(decrypted.reminders)
    ? decrypted.reminders
    : currentMeta.reminders;
  const hasSignatureKey = Object.prototype.hasOwnProperty.call(decrypted, 'signatureDataUrl');
  const restoredSignature =
    hasSignatureKey && typeof decrypted.signatureDataUrl === 'string'
      ? decrypted.signatureDataUrl
      : currentMeta.signatureDataUrl;

  const nextMeta: VaultMetaRecord = {
    ...currentMeta,
    profile: restoredProfile,
    members: restoredMembers,
    packages: restoredPackages,
    widgets: restoredWidgets,
    reminders: restoredReminders,
    signatureDataUrl: restoredSignature,
    onboardingCompleted:
      typeof decrypted.onboardingCompleted === 'boolean'
        ? decrypted.onboardingCompleted
        : currentMeta.onboardingCompleted ?? true,
    settings: restoredSettings,
  };

  // Pre-encrypt ALL documents in memory BEFORE touching IndexedDB so a failure never wipes existing data
  const encryptedRecords: StoredEncryptedDoc[] = await Promise.all(
    normalizedDocs.map(async (doc) => {
      const payload = await encryptJSON(doc, currentKey);
      const record: StoredEncryptedDoc = { id: doc.id, payload };
      if (nextMeta.settings.emergencyEnabled && doc.isEmergency && !doc.deletedAt && doc.pages[0]) {
        record.emergencyTitle = doc.title;
        record.emergencyDocNumber = doc.docNumber;
        record.emergencyPage = doc.pages[0];
      }
      return record;
    })
  );

  // Atomic IndexedDB replacement in a single readwrite transaction
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_DOCS], 'readwrite');
    tx.objectStore(STORE_META).put(nextMeta);
    const docsStore = tx.objectStore(STORE_DOCS);
    docsStore.clear();
    for (const rec of encryptedRecords) {
      docsStore.put(rec);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaksi pemulihan dibatalkan.'));
  });

  // Restore reminder schedule object ({ day30, day7, day1, day0 }) and notify PengingatView live
  let hasReminderIntervals = false;
  if (isValidReminderIntervalBackup(decrypted.reminderIntervals)) {
    try {
      localStorage.setItem(REMINDER_INTERVAL_KEY, JSON.stringify(decrypted.reminderIntervals));
      window.dispatchEvent(new CustomEvent('brankasbiru:reminder-intervals-updated'));
      hasReminderIntervals = true;
    } catch {
      // ignore localStorage write issues
    }
  }

  const trashedDocCount = normalizedDocs.filter((d) => Boolean(d.deletedAt)).length;
  return {
    meta: nextMeta,
    documents: normalizedDocs,
    summary: {
      docCount: normalizedDocs.length,
      activeDocCount: normalizedDocs.length - trashedDocCount,
      trashedDocCount,
      memberCount: restoredMembers.length,
      packageCount: restoredPackages.length,
      reminderCount: restoredReminders.length,
      hasSignature: Boolean(restoredSignature),
      hasSettings,
      hasReminderIntervals,
    },
  };
}
