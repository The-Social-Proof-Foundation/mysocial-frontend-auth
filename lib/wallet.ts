'use client';

import { Ed25519Keypair } from '@socialproof/myso/keypairs/ed25519';
import * as bip39 from 'bip39';

export const DERIVATION_PATH = "m/44'/6976'/0'/0'/0'";

/** Every account is rooted in a 12-word phrase (BIP39, 128-bit entropy). */
export async function generateNewWallet(): Promise<{ address: string; mnemonic: string }> {
  const mnemonic = bip39.generateMnemonic(128);
  if (!bip39.validateMnemonic(mnemonic)) {
    throw new Error('Generated mnemonic is invalid');
  }
  return { address: phraseKeypair(mnemonic).toMySoAddress(), mnemonic };
}

/** The phrase key (account seed) for a recovery phrase. Validates the BIP39 checksum. */
export function phraseKeypair(mnemonic: string): Ed25519Keypair {
  const normalized = normalizeMnemonic(mnemonic);
  if (!bip39.validateMnemonic(normalized)) {
    throw new Error("This isn't a valid recovery phrase. Check the words and their order.");
  }
  return Ed25519Keypair.deriveKeypair(normalized, DERIVATION_PATH);
}

export function normalizeMnemonic(mnemonic: string): string {
  return mnemonic.trim().toLowerCase().split(/\s+/).join(' ');
}

/** Hex Ed25519 public key of the phrase key (the phrase member of a social account). */
export function phrasePublicKeyHex(mnemonic: string): string {
  return toHex(phraseKeypair(mnemonic).getPublicKey().toRawBytes());
}

export function getAppRedirectUri(): string {
  const uri = process.env.NEXT_PUBLIC_APP_REDIRECT_URI?.trim();
  if (uri) return uri;
  if (typeof window !== 'undefined') return window.location.origin;
  return 'http://localhost:3000';
}

/** The phrase key's secret (bech32), handed to the opener on popup completion only. */
export function exportSigningKey(mnemonic: string): string {
  return phraseKeypair(mnemonic).getSecretKey();
}

/**
 * Sign a UTF-8 message with the phrase key. Returns a base64 Ed25519 SimpleSignature
 * (97 bytes: 0x00 + 64-byte signature + 32-byte public key), as the salt service expects.
 */
export async function signMessage(mnemonic: string, message: string): Promise<string> {
  const keypair = phraseKeypair(mnemonic);
  const sigBytes = await keypair.sign(new TextEncoder().encode(message));
  const pubkeyBytes = keypair.getPublicKey().toRawBytes();
  const simpleSig = new Uint8Array(1 + sigBytes.length + pubkeyBytes.length);
  simpleSig[0] = 0x00;
  simpleSig.set(sigBytes, 1);
  simpleSig.set(pubkeyBytes, 1 + sigBytes.length);
  let binary = '';
  for (let i = 0; i < simpleSig.length; i++) binary += String.fromCharCode(simpleSig[i]);
  return btoa(binary);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
