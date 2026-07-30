import { decryptJson, encryptJson } from "./crypto";

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

describe("cloud encryption", () => {
  it("round-trips JSON without exposing plaintext", async () => {
    const source = { title: "不会上传明文", nested: [1, 2, 3] };
    const encrypted = await encryptJson(source, "a strong local password");
    expect(encrypted).toMatchObject({
      version: 2,
      kdf: "PBKDF2-SHA256",
      iterations: 600_000
    });
    expect(JSON.stringify(encrypted)).not.toContain(source.title);
    await expect(decryptJson(encrypted, "a strong local password")).resolves.toEqual(source);
  });

  it("rejects a wrong password", async () => {
    const encrypted = await encryptJson({ secret: true }, "correct password");
    await expect(decryptJson(encrypted, "wrong password")).rejects.toThrow(
      "无法解密云端数据"
    );
  });

  it("continues to decrypt legacy version 1 vaults", async () => {
    const password = "legacy encryption password";
    const source = { title: "旧版云端文件" };
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const material = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    const key = await crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt,
        iterations: 210_000,
        hash: "SHA-256"
      },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt"]
    );
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(JSON.stringify(source))
    );

    await expect(
      decryptJson(
        {
          version: 1,
          salt: bytesToBase64(salt),
          iv: bytesToBase64(iv),
          data: bytesToBase64(new Uint8Array(data))
        },
        password
      )
    ).resolves.toEqual(source);
  });
});
