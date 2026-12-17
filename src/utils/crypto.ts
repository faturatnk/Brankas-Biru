// Client-side AES-256-GCM encryption + PBKDF2-SHA256 key derivation using Web Crypto API

const PBKDF2_ITERATIONS = 100_000;

export function generateSaltBase64(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return uint8ToBase64(bytes);
}

export async function generateMasterKeyBytes(): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return uint8ToBase64(bytes);
}

export async function importMasterKey(masterKeyBase64: string): Promise<CryptoKey> {
  const raw = base64ToUint8(masterKeyBase64);
  return crypto.subtle.importKey(
    'raw',
    raw.buffer as ArrayBuffer,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function deriveVaultKey(secret: string, saltBase64: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const material = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  const salt = base64ToUint8(saltBase64);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function hashPinVerifier(secret: string, saltBase64: string): Promise<string> {
  const enc = new TextEncoder();
  const data = enc.encode(`${saltBase64}::${secret}::brankasbiru-v1`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return uint8ToBase64(new Uint8Array(digest));
}

export interface EncryptedPayload {
  iv: string;
  ciphertext: string;
}

export async function encryptJSON<T>(data: T, key: CryptoKey): Promise<EncryptedPayload> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    encoded
  );
  return {
    iv: uint8ToBase64(iv),
    ciphertext: uint8ToBase64(new Uint8Array(cipherBuffer)),
  };
}

export async function decryptJSON<T>(payload: EncryptedPayload, key: CryptoKey): Promise<T> {
  const iv = base64ToUint8(payload.iv);
  const ciphertext = base64ToUint8(payload.ciphertext);
  const plainBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    ciphertext.buffer as ArrayBuffer
  );
  const jsonText = new TextDecoder().decode(plainBuffer);
  return JSON.parse(jsonText) as T;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
