import { describe, expect, it } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  verifyPassword,
} from '../src/utils/crypto.js';

describe('crypto helpers', () => {
  it('hashes and verifies passwords with per-user salts', async () => {
    const hash1 = await hashPassword('brother-tunes-99');
    const hash2 = await hashPassword('brother-tunes-99');

    expect(hash1).not.toEqual(hash2);
    expect(await verifyPassword('brother-tunes-99', hash1)).toBe(true);
    expect(await verifyPassword('wrong-password', hash1)).toBe(false);
  });

  it('encrypts and decrypts secrets with AES-256-GCM', () => {
    const key = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const token = 'spotify-secret-refresh-token-xyz';
    const ciphertext = encryptSecret(token, key);

    expect(ciphertext).not.toContain(token);
    expect(decryptSecret(ciphertext, key)).toBe(token);
  });
});
