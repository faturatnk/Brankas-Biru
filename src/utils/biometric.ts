import { Capacitor, registerPlugin } from '@capacitor/core';

export type BiometricMethod =
  | 'android-biometric'
  | 'android-credential'
  | 'webauthn-platform'
  | 'webauthn-roaming'
  | 'none';

export interface BiometricAvailability {
  available: boolean;
  enrolledOnDevice: boolean;
  hasDeviceCredential: boolean;
  method: BiometricMethod;
  labelId: string;
  labelEn: string;
  detailId: string;
  detailEn: string;
  isNative: boolean;
  requiresUserGesture: boolean;
  unavailableReason?:
    | 'iframe_blocked'
    | 'insecure_context'
    | 'no_hardware'
    | 'not_enrolled'
    | 'unsupported_browser'
    | 'unknown';
}

export interface BiometricEnrollmentRecord {
  version: 1;
  mode: 'android-keystore' | 'webauthn-prf' | 'webauthn-verified';
  method: BiometricMethod;
  label: string;
  enrolledAt: string;
  // WebAuthn metadata (omitted on Android Keystore native mode)
  credentialIdB64?: string;
  prfSaltB64?: string;
  // Local fallback token when WebAuthn authenticator does not support PRF extension
  localTokenB64?: string;
  transports?: AuthenticatorTransport[];
}

export interface BiometricActionResult<T = void> {
  ok: boolean;
  data?: T;
  cancelled?: boolean;
  errorCode?:
    | 'cancelled'
    | 'failed'
    | 'lockout'
    | 'not_available'
    | 'not_enrolled'
    | 'key_invalidated'
    | 'iframe_blocked'
    | 'insecure_context'
    | 'unknown';
  message?: string;
}

interface NativeBiometricPlugin {
  isAvailable(): Promise<{
    available: boolean;
    biometricEnrolled: boolean;
    hasDeviceCredential: boolean;
    strongBiometry: boolean;
    hasFaceOrIris?: boolean;
    hasFingerprint?: boolean;
    status: string;
  }>;
  saveSecret(options: {
    secret: string;
    title: string;
    subtitle: string;
    negativeText: string;
    allowDeviceCredential: boolean;
  }): Promise<{ saved: boolean; usedDeviceCredential?: boolean }>;
  getSecret(options: {
    title: string;
    subtitle: string;
    negativeText: string;
    allowDeviceCredential: boolean;
  }): Promise<{ secret: string; usedDeviceCredential?: boolean }>;
  hasSecret(): Promise<{ exists: boolean }>;
  deleteSecret(): Promise<{ deleted: boolean }>;
  verifyOnly(options: {
    title: string;
    subtitle: string;
    negativeText: string;
    allowDeviceCredential: boolean;
  }): Promise<{ verified: boolean }>;
}

const NativeBiometric = registerPlugin<NativeBiometricPlugin>('BiometricAuth');

// --- Binary helpers (URL-safe / standard base64) ---
function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

function detectPlatformLabel(): {
  id: string;
  en: string;
  detailId: string;
  detailEn: string;
} {
  if (typeof navigator === 'undefined') {
    return {
      id: 'Biometrik Perangkat',
      en: 'Device Biometrics',
      detailId: 'Sidik jari, wajah, atau kunci layar perangkat',
      detailEn: 'Fingerprint, face unlock, or device screen lock',
    };
  }
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isMac = /Macintosh|Mac OS X/i.test(ua) && !isIOS;
  const isWindows = /Windows/i.test(ua);
  const isAndroid = /Android/i.test(ua);

  if (isIOS) {
    return {
      id: 'Face ID / Touch ID',
      en: 'Face ID / Touch ID',
      detailId: 'Gunakan Face ID, Touch ID, atau Passkey Apple',
      detailEn: 'Use Apple Face ID, Touch ID, or Passkey',
    };
  }
  if (isMac) {
    return {
      id: 'Touch ID / Passkey',
      en: 'Touch ID / Passkey',
      detailId: 'Gunakan Touch ID Mac atau kunci sandi sistem',
      detailEn: 'Use Mac Touch ID or system passkey',
    };
  }
  if (isWindows) {
    return {
      id: 'Windows Hello',
      en: 'Windows Hello',
      detailId: 'Gunakan Sidik Jari, Wajah, atau PIN Windows Hello',
      detailEn: 'Use Windows Hello fingerprint, face, or PIN',
    };
  }
  if (isAndroid) {
    return {
      id: 'Sidik Jari / Wajah',
      en: 'Fingerprint / Face Unlock',
      detailId: 'Gunakan sidik jari, pengenal wajah, atau kunci layar HP',
      detailEn: 'Use fingerprint, face unlock, or screen lock',
    };
  }
  return {
    id: 'Biometrik / Passkey',
    en: 'Biometrics / Passkey',
    detailId: 'Gunakan sidik jari, kunci layar, atau Passkey perangkat',
    detailEn: 'Use device biometrics, screen lock, or Passkey',
  };
}

function isInsideIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function checkBiometricAvailability(): Promise<BiometricAvailability> {
  // 1. Native Android APK (Capacitor custom plugin BiometricAuthPlugin)
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    try {
      const info = await NativeBiometric.isAvailable();
      if (info.biometricEnrolled) {
        const labelId = info.hasFingerprint && info.hasFaceOrIris
          ? 'Sidik Jari / Wajah'
          : info.hasFaceOrIris && !info.hasFingerprint
          ? 'Pengenal Wajah'
          : 'Sidik Jari / Biometrik';
        const labelEn = info.hasFingerprint && info.hasFaceOrIris
          ? 'Fingerprint / Face Unlock'
          : info.hasFaceOrIris && !info.hasFingerprint
          ? 'Face Unlock'
          : 'Fingerprint / Biometrics';
        return {
          available: true,
          enrolledOnDevice: true,
          hasDeviceCredential: Boolean(info.hasDeviceCredential),
          method: 'android-biometric',
          labelId,
          labelEn,
          detailId: 'Diamankan oleh Android Keystore langsung di perangkat ini',
          detailEn: 'Secured by hardware Android Keystore on this device',
          isNative: true,
          requiresUserGesture: false,
        };
      }
      if (info.hasDeviceCredential) {
        return {
          available: true,
          enrolledOnDevice: true,
          hasDeviceCredential: true,
          method: 'android-credential',
          labelId: 'Kunci Layar HP',
          labelEn: 'Screen Lock',
          detailId: 'Gunakan Pola, PIN, atau Sandi layar HP (daftarkan sidik jari agar lebih cepat)',
          detailEn: 'Use phone pattern, PIN, or password (enroll fingerprint for faster unlock)',
          isNative: true,
          requiresUserGesture: false,
        };
      }
      return {
        available: false,
        enrolledOnDevice: false,
        hasDeviceCredential: false,
        method: 'none',
        labelId: 'Biometrik Tidak Aktif',
        labelEn: 'Biometrics Unavailable',
        detailId:
          info.status === 'no_hardware'
            ? 'HP ini tidak memiliki sensor biometrik dan kunci layar belum diatur.'
            : 'Aktifkan Sidik Jari, Wajah, atau Kunci Layar di Pengaturan Android terlebih dahulu.',
        detailEn:
          info.status === 'no_hardware'
            ? 'No biometric hardware found and no screen lock is set.'
            : 'Enable Fingerprint, Face Unlock, or Screen Lock in Android Settings first.',
        isNative: true,
        requiresUserGesture: false,
        unavailableReason: info.status === 'no_hardware' ? 'no_hardware' : 'not_enrolled',
      };
    } catch {
      return {
        available: false,
        enrolledOnDevice: false,
        hasDeviceCredential: false,
        method: 'none',
        labelId: 'Biometrik Perangkat',
        labelEn: 'Device Biometrics',
        detailId: 'Perbarui APK ke versi terbaru untuk mengaktifkan kunci sidik jari & wajah bawaan Android.',
        detailEn: 'Update APK to the latest build to enable native Android biometric unlock.',
        isNative: true,
        requiresUserGesture: false,
        unavailableReason: 'unsupported_browser',
      };
    }
  }

  // 2. Web / PWA / Desktop / iOS / Android Browser via WebAuthn
  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) {
    return {
      available: false,
      enrolledOnDevice: false,
      hasDeviceCredential: false,
      method: 'none',
      labelId: 'Biometrik Tidak Didukung',
      labelEn: 'Biometrics Unsupported',
      detailId: 'Browser ini belum mendukung WebAuthn/Passkey. Gunakan Chrome, Safari, Edge, atau APK Android.',
      detailEn: 'This browser does not support WebAuthn/Passkey. Use Chrome, Safari, Edge, or Android APK.',
      isNative: false,
      requiresUserGesture: true,
      unavailableReason: 'unsupported_browser',
    };
  }

  if (!window.isSecureContext) {
    return {
      available: false,
      enrolledOnDevice: false,
      hasDeviceCredential: false,
      method: 'none',
      labelId: 'Biometrik Butuh HTTPS',
      labelEn: 'HTTPS Required',
      detailId: 'Buka aplikasi melalui alamat HTTPS, instal sebagai PWA, atau gunakan APK Android.',
      detailEn: 'Open via HTTPS, install as PWA, or use the Android APK.',
      isNative: false,
      requiresUserGesture: true,
      unavailableReason: 'insecure_context',
    };
  }

  // Check if platform authenticator (Touch ID, Face ID, Windows Hello, Android Biometric) exists
  const labels = detectPlatformLabel();
  let hasPlatform = false;
  try {
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      hasPlatform = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
  } catch {
    hasPlatform = false;
  }

  if (hasPlatform) {
    const inFrame = isInsideIframe();
    return {
      available: !inFrame,
      enrolledOnDevice: !inFrame,
      hasDeviceCredential: true,
      method: 'webauthn-platform',
      labelId: labels.id,
      labelEn: labels.en,
      detailId: inFrame
        ? 'Buka aplikasi di tab penuh atau instal PWA/APK untuk mengaktifkan biometrik perangkat.'
        : labels.detailId,
      detailEn: inFrame
        ? 'Open the app in a full browser tab or install PWA/APK to enable device biometrics.'
        : labels.detailEn,
      isNative: false,
      requiresUserGesture: true,
      ...(inFrame ? { unavailableReason: 'iframe_blocked' as const } : {}),
    };
  }

  // Fallback: roaming security key / cross-device passkey (USB YubiKey / Bluetooth / Phone QR)
  const inFrame = isInsideIframe();
  return {
    available: !inFrame,
    enrolledOnDevice: false,
    hasDeviceCredential: false,
    method: 'webauthn-roaming',
    labelId: 'Passkey / Kunci Keamanan',
    labelEn: 'Passkey / Security Key',
    detailId: inFrame
      ? 'Buka aplikasi di tab penuh atau instal PWA/APK untuk memakai Passkey/Kunci Keamanan.'
      : 'Gunakan Passkey ponsel lain atau kunci keamanan USB/NFC untuk membuka brankas.',
    detailEn: inFrame
      ? 'Open in a full tab or install PWA/APK to use Passkey/Security Key.'
      : 'Use a cross-device Passkey or USB/NFC security key to unlock.',
    isNative: false,
    requiresUserGesture: true,
    ...(inFrame ? { unavailableReason: 'iframe_blocked' as const } : {}),
  };
}

function mapWebAuthnError(err: unknown, lang: 'id' | 'en'): BiometricActionResult<never> {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : '';
  const lower = `${name} ${msg}`.toLowerCase();

  if (lower.includes('notallowed') || lower.includes('abort') || lower.includes('cancel')) {
    if (lower.includes('publickey-credentials') || lower.includes('permissions policy')) {
      return {
        ok: false,
        errorCode: 'iframe_blocked',
        message:
          lang === 'id'
            ? 'Browser memblokir biometrik di dalam pratinjau. Buka di tab penuh atau instal APK/PWA.'
            : 'Browser blocked biometrics in embedded preview. Open in a full tab or install APK/PWA.',
      };
    }
    return {
      ok: false,
      cancelled: true,
      errorCode: 'cancelled',
      message:
        lang === 'id' ? 'Verifikasi biometrik dibatalkan.' : 'Biometric verification cancelled.',
    };
  }
  if (lower.includes('securityerror')) {
    return {
      ok: false,
      errorCode: 'insecure_context',
      message:
        lang === 'id'
          ? 'Biometrik membutuhkan koneksi HTTPS penuh atau APK Android.'
          : 'Biometrics require HTTPS or the Android APK.',
    };
  }
  if (lower.includes('invalidstate')) {
    return {
      ok: false,
      errorCode: 'failed',
      message:
        lang === 'id'
          ? 'Kredensial biometrik sudah terdaftar. Silakan coba lagi.'
          : 'Biometric credential already registered. Please try again.',
    };
  }
  if (lower.includes('notsupported')) {
    return {
      ok: false,
      errorCode: 'not_available',
      message:
        lang === 'id'
          ? 'Perangkat atau browser ini belum mendukung metode biometrik tersebut.'
          : 'This device or browser does not support that biometric method.',
    };
  }
  return {
    ok: false,
    errorCode: 'failed',
    message:
      msg ||
      (lang === 'id'
        ? 'Verifikasi biometrik gagal. Silakan gunakan PIN.'
        : 'Biometric verification failed. Please use your PIN.'),
  };
}

function mapNativeError(err: unknown, lang: 'id' | 'en'): BiometricActionResult<never> {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  if (lower.includes('cancel') || lower.includes('batal') || lower.includes('use_pin')) {
    return {
      ok: false,
      cancelled: true,
      errorCode: 'cancelled',
      message: lang === 'id' ? 'Verifikasi biometrik dibatalkan.' : 'Biometric verification cancelled.',
    };
  }
  if (lower.includes('lockout') || lower.includes('terkunci sementara') || lower.includes('terlalu banyak')) {
    return {
      ok: false,
      errorCode: 'lockout',
      message:
        lang === 'id'
          ? 'Terlalu banyak percobaan gagal. Gunakan PIN brankas untuk membuka.'
          : 'Too many failed attempts. Please unlock with your vault PIN.',
    };
  }
  if (lower.includes('invalidated')) {
    return {
      ok: false,
      errorCode: 'key_invalidated',
      message:
        lang === 'id'
          ? 'Data biometrik perangkat berubah. Masuk dengan PIN lalu aktifkan ulang biometrik.'
          : 'Device biometrics changed. Sign in with PIN and re-enable biometrics.',
    };
  }
  if (lower.includes('not_enrolled') || lower.includes('belum terdaftar')) {
    return {
      ok: false,
      errorCode: 'not_enrolled',
      message:
        lang === 'id'
          ? 'Belum ada sidik jari/wajah/kunci layar yang diatur di perangkat.'
          : 'No fingerprint, face unlock, or screen lock is enrolled on this device.',
    };
  }
  return {
    ok: false,
    errorCode: 'failed',
    message:
      raw ||
      (lang === 'id'
        ? 'Gagal memverifikasi biometrik. Gunakan PIN brankas.'
        : 'Biometric verification failed. Use your vault PIN.'),
  };
}

// --- Public API used by storage.ts, PinLockscreen, PengaturanView, and OnboardingFlow ---

export interface EnrollBiometricOutput {
  record: BiometricEnrollmentRecord;
  // Secret string used to wrap masterKeyB64 when mode is webauthn-prf or webauthn-verified
  wrapSecret?: string;
}

export async function enrollDeviceBiometric(opts: {
  masterKeyB64: string;
  nickname?: string;
  lang: 'id' | 'en';
  preferredMethod?: BiometricMethod;
}): Promise<BiometricActionResult<EnrollBiometricOutput>> {
  const { masterKeyB64, nickname, lang } = opts;
  const availability = await checkBiometricAvailability();
  if (!availability.available) {
    return {
      ok: false,
      errorCode:
        availability.unavailableReason === 'iframe_blocked'
          ? 'iframe_blocked'
          : availability.unavailableReason === 'insecure_context'
          ? 'insecure_context'
          : availability.unavailableReason === 'not_enrolled'
          ? 'not_enrolled'
          : 'not_available',
      message: lang === 'id' ? availability.detailId : availability.detailEn,
    };
  }

  // Path A: Native Android APK — hardware-backed Android Keystore + BiometricPrompt
  if (availability.isNative) {
    try {
      const res = await NativeBiometric.saveSecret({
        secret: masterKeyB64,
        title: lang === 'id' ? 'Aktifkan Biometrik BrankasBiru' : 'Enable BrankasBiru Biometrics',
        subtitle:
          lang === 'id'
            ? 'Verifikasi identitas untuk mengaktifkan buka cepat'
            : 'Verify your identity to enable quick unlock',
        negativeText: lang === 'id' ? 'Batal' : 'Cancel',
        allowDeviceCredential: true,
      });
      if (!res.saved) {
        return {
          ok: false,
          errorCode: 'failed',
          message:
            lang === 'id'
              ? 'Gagal menyimpan kunci biometrik di perangkat.'
              : 'Failed to store biometric key on device.',
        };
      }
      return {
        ok: true,
        data: {
          record: {
            version: 1,
            mode: 'android-keystore',
            method: res.usedDeviceCredential ? 'android-credential' : 'android-biometric',
            label: res.usedDeviceCredential
              ? lang === 'id'
                ? 'Kunci Layar HP'
                : 'Screen Lock'
              : lang === 'id'
              ? availability.labelId
              : availability.labelEn,
            enrolledAt: new Date().toISOString(),
          },
        },
      };
    } catch (err) {
      return mapNativeError(err, lang);
    }
  }

  // Path B: Web / PWA / Desktop / iOS / Android Browser — WebAuthn (with PRF extension if supported)
  try {
    const challenge = randomBytes(32);
    const userId = randomBytes(16);
    const prfSalt = randomBytes(32);
    const displayName = (nickname || 'Pengguna').trim() || 'Pengguna';
    const isRoaming = (opts.preferredMethod || availability.method) === 'webauthn-roaming';

    const creationOptions: PublicKeyCredentialCreationOptions = {
      challenge: challenge.buffer as ArrayBuffer,
      rp: { name: 'BrankasBiru' },
      user: {
        id: userId.buffer as ArrayBuffer,
        name: `vault-${displayName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'user'}@brankasbiru.local`,
        displayName,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 }, // ES256
        { type: 'public-key', alg: -257 }, // RS256
      ],
      authenticatorSelection: {
        ...(isRoaming ? {} : { authenticatorAttachment: 'platform' as AuthenticatorAttachment }),
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60_000,
      attestation: 'none',
      extensions: {
        prf: {
          eval: {
            first: prfSalt.buffer as ArrayBuffer,
          },
        },
      } as AuthenticationExtensionsClientInputs,
    };

    const credential = (await navigator.credentials.create({
      publicKey: creationOptions,
    })) as PublicKeyCredential | null;

    if (!credential) {
      return {
        ok: false,
        cancelled: true,
        errorCode: 'cancelled',
        message: lang === 'id' ? 'Pendaftaran biometrik dibatalkan.' : 'Biometric setup cancelled.',
      };
    }

    const rawIdBytes = new Uint8Array(credential.rawId);
    const credentialIdB64 = bytesToBase64(rawIdBytes);
    const transports =
      typeof (credential.response as AuthenticatorAttestationResponse).getTransports === 'function'
        ? ((credential.response as AuthenticatorAttestationResponse).getTransports() as AuthenticatorTransport[])
        : undefined;

    // Check if the authenticator returned hardware-derived PRF bytes
    const extResults = credential.getClientExtensionResults() as {
      prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } };
    };
    const prfFirst = extResults?.prf?.results?.first;

    if (prfFirst && prfFirst.byteLength >= 16) {
      return {
        ok: true,
        data: {
          record: {
            version: 1,
            mode: 'webauthn-prf',
            method: isRoaming ? 'webauthn-roaming' : 'webauthn-platform',
            label: lang === 'id' ? availability.labelId : availability.labelEn,
            enrolledAt: new Date().toISOString(),
            credentialIdB64,
            prfSaltB64: bytesToBase64(prfSalt),
            ...(transports?.length ? { transports } : {}),
          },
          wrapSecret: bytesToBase64(new Uint8Array(prfFirst)),
        },
      };
    }

    // Fallback for authenticators without PRF support (e.g. older Chrome/Safari/Windows Hello)
    const localTokenB64 = bytesToBase64(randomBytes(32));
    return {
      ok: true,
      data: {
        record: {
          version: 1,
          mode: 'webauthn-verified',
          method: isRoaming ? 'webauthn-roaming' : 'webauthn-platform',
          label: lang === 'id' ? availability.labelId : availability.labelEn,
          enrolledAt: new Date().toISOString(),
          credentialIdB64,
          localTokenB64,
          ...(transports?.length ? { transports } : {}),
        },
        wrapSecret: localTokenB64,
      },
    };
  } catch (err) {
    return mapWebAuthnError(err, lang);
  }
}

export async function authenticateDeviceBiometric(opts: {
  record: BiometricEnrollmentRecord;
  lang: 'id' | 'en';
  titleId?: string;
  titleEn?: string;
  subtitleId?: string;
  subtitleEn?: string;
}): Promise<BiometricActionResult<{ masterKeyB64?: string; wrapSecret?: string }>> {
  const { record, lang } = opts;

  // Path A: Android Native Keystore + BiometricPrompt
  if (record.mode === 'android-keystore') {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
      return {
        ok: false,
        errorCode: 'not_available',
        message:
          lang === 'id'
            ? 'Biometrik ini terdaftar di APK Android. Masuk dengan PIN.'
            : 'This biometric is enrolled on Android APK. Sign in with PIN.',
      };
    }
    try {
      const res = await NativeBiometric.getSecret({
        title: opts.titleId && lang === 'id' ? opts.titleId : opts.titleEn || (lang === 'id' ? 'Buka BrankasBiru' : 'Unlock BrankasBiru'),
        subtitle:
          opts.subtitleId && lang === 'id'
            ? opts.subtitleId
            : opts.subtitleEn ||
              (lang === 'id'
                ? 'Sentuh sensor sidik jari atau arahkan wajah Anda'
                : 'Use your fingerprint, face, or screen lock'),
        negativeText: lang === 'id' ? 'Gunakan PIN' : 'Use PIN',
        allowDeviceCredential: true,
      });
      if (!res.secret) {
        return {
          ok: false,
          errorCode: 'key_invalidated',
          message:
            lang === 'id'
              ? 'Kunci biometrik kosong atau berubah. Masuk dengan PIN lalu aktifkan ulang.'
              : 'Biometric key missing or changed. Unlock with PIN and re-enable.',
        };
      }
      return { ok: true, data: { masterKeyB64: res.secret } };
    } catch (err) {
      return mapNativeError(err, lang);
    }
  }

  // Path B: WebAuthn Assertion (PRF or verified mode)
  if (!record.credentialIdB64 || typeof window === 'undefined' || !window.PublicKeyCredential) {
    return {
      ok: false,
      errorCode: 'not_available',
      message:
        lang === 'id'
          ? 'Biometrik browser tidak tersedia. Silakan gunakan PIN.'
          : 'Browser biometrics unavailable. Please use your PIN.',
    };
  }

  try {
    const challenge = randomBytes(32);
    const credIdBytes = base64ToBytes(record.credentialIdB64);

    const requestOptions: PublicKeyCredentialRequestOptions = {
      challenge: challenge.buffer as ArrayBuffer,
      allowCredentials: [
        {
          id: credIdBytes.buffer as ArrayBuffer,
          type: 'public-key',
          ...(record.transports?.length ? { transports: record.transports } : {}),
        },
      ],
      userVerification: 'required',
      timeout: 60_000,
      ...(record.mode === 'webauthn-prf' && record.prfSaltB64
        ? {
            extensions: {
              prf: {
                eval: {
                  first: base64ToBytes(record.prfSaltB64).buffer as ArrayBuffer,
                },
              },
            } as AuthenticationExtensionsClientInputs,
          }
        : {}),
    };

    const assertion = (await navigator.credentials.get({
      publicKey: requestOptions,
    })) as PublicKeyCredential | null;

    if (!assertion) {
      return {
        ok: false,
        cancelled: true,
        errorCode: 'cancelled',
        message: lang === 'id' ? 'Verifikasi dibatalkan.' : 'Verification cancelled.',
      };
    }

    // Verify credential ID matches enrolled credential
    const returnedId = bytesToBase64(new Uint8Array(assertion.rawId));
    if (returnedId !== record.credentialIdB64) {
      return {
        ok: false,
        errorCode: 'failed',
        message:
          lang === 'id'
            ? 'Kredensial biometrik tidak cocok dengan perangkat ini.'
            : 'Biometric credential does not match this device.',
      };
    }

    // Verify Authenticator Data UV (User Verified) flag (bit 2 = 0x04) at byte index 32
    const authResponse = assertion.response as AuthenticatorAssertionResponse;
    if (authResponse?.authenticatorData) {
      const authData = new Uint8Array(authResponse.authenticatorData);
      if (authData.length >= 33) {
        const flags = authData[32];
        const userPresent = (flags & 0x01) !== 0;
        const userVerified = (flags & 0x04) !== 0;
        if (!userPresent || !userVerified) {
          return {
            ok: false,
            errorCode: 'failed',
            message:
              lang === 'id'
                ? 'Verifikasi identitas pengguna tidak terpenuhi. Gunakan PIN.'
                : 'User verification was not confirmed. Please use your PIN.',
          };
        }
      }
    }

    if (record.mode === 'webauthn-prf') {
      const extResults = assertion.getClientExtensionResults() as {
        prf?: { results?: { first?: ArrayBuffer } };
      };
      const prfFirst = extResults?.prf?.results?.first;
      if (!prfFirst || prfFirst.byteLength < 16) {
        return {
          ok: false,
          errorCode: 'key_invalidated',
          message:
            lang === 'id'
              ? 'Kunci perangkat keras biometrik tidak tersedia. Masuk dengan PIN lalu aktifkan ulang.'
              : 'Hardware biometric key unavailable. Unlock with PIN and re-enable.',
        };
      }
      return { ok: true, data: { wrapSecret: bytesToBase64(new Uint8Array(prfFirst)) } };
    }

    if (!record.localTokenB64) {
      return {
        ok: false,
        errorCode: 'key_invalidated',
        message:
          lang === 'id'
            ? 'Data biometrik tidak lengkap. Masuk dengan PIN lalu aktifkan ulang.'
            : 'Biometric record incomplete. Unlock with PIN and re-enable.',
      };
    }

    return { ok: true, data: { wrapSecret: record.localTokenB64 } };
  } catch (err) {
    return mapWebAuthnError(err, lang);
  }
}

export async function clearNativeBiometricSecret(): Promise<void> {
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    try {
      await NativeBiometric.deleteSecret();
    } catch {
      // ignore cleanup failures
    }
  }
}

export async function hasNativeBiometricSecret(): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return false;
  }
  try {
    const res = await NativeBiometric.hasSecret();
    return Boolean(res.exists);
  } catch {
    return false;
  }
}
