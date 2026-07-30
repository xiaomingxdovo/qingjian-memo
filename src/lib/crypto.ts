interface EncryptedEnvelopeBase {
  salt: string;
  iv: string;
  data: string;
}

export type EncryptedEnvelope =
  | (EncryptedEnvelopeBase & { version: 1 })
  | (EncryptedEnvelopeBase & {
      version: 2;
      kdf: "PBKDF2-SHA256";
      iterations: number;
    });

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const LEGACY_PBKDF2_ITERATIONS = 210_000;
const CURRENT_PBKDF2_ITERATIONS = 600_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
): Promise<CryptoKey> {
  const sourceKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256"
    },
    sourceKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptJson(value: unknown, passphrase: string): Promise<EncryptedEnvelope> {
  if (!passphrase) throw new Error("请填写云端加密密码");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, CURRENT_PBKDF2_ITERATIONS);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify(value))
  );
  return {
    version: 2,
    kdf: "PBKDF2-SHA256",
    iterations: CURRENT_PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(encrypted))
  };
}

export async function decryptJson<T>(
  envelope: EncryptedEnvelope,
  passphrase: string
): Promise<T> {
  try {
    const iterations =
      envelope.version === 1
        ? LEGACY_PBKDF2_ITERATIONS
        : envelope.version === 2 &&
            envelope.kdf === "PBKDF2-SHA256" &&
            Number.isInteger(envelope.iterations) &&
            envelope.iterations >= LEGACY_PBKDF2_ITERATIONS &&
            envelope.iterations <= 2_000_000
          ? envelope.iterations
          : 0;
    if (!iterations) throw new Error("Unsupported version");
    const salt = base64ToBytes(envelope.salt);
    const iv = base64ToBytes(envelope.iv);
    const data = base64ToBytes(envelope.data);
    const key = await deriveKey(passphrase, salt, iterations);
    const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
    return JSON.parse(decoder.decode(decrypted)) as T;
  } catch {
    throw new Error("无法解密云端数据，请检查加密密码和云端文件");
  }
}
