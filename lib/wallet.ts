'use client';

import type { Keypair } from '@socialproof/myso/cryptography';
import { MLDSA65Keypair } from '@socialproof/myso/keypairs/mldsa65';
import * as bip39 from 'bip39';

/** The account key: ML-DSA-65, so accounts keep authorizing once the network requires post-quantum authorization. */
export const DERIVATION_PATH = "m/94'/6976'/0'/0'/0'";

/** Every account is rooted in a 12-word phrase (BIP39, 128-bit entropy). */
export async function generateNewWallet(): Promise<{ address: string; mnemonic: string }> {
  const mnemonic = bip39.generateMnemonic(128);
  if (!bip39.validateMnemonic(mnemonic)) {
    throw new Error('Generated mnemonic is invalid');
  }
  return { address: phraseKeypair(mnemonic).toMySoAddress(), mnemonic };
}

function validatedMnemonic(mnemonic: string): string {
  const normalized = normalizeMnemonic(mnemonic);
  if (!bip39.validateMnemonic(normalized)) {
    throw new Error("This isn't a valid recovery phrase. Check the words and their order.");
  }
  return normalized;
}

/** The phrase key (ML-DSA-65) for a recovery phrase. Validates the BIP39 checksum. */
export function phraseKeypair(mnemonic: string): Keypair {
  return MLDSA65Keypair.deriveKeypair(validatedMnemonic(mnemonic), DERIVATION_PATH);
}

export function normalizeMnemonic(mnemonic: string): string {
  return mnemonic.trim().toLowerCase().split(/\s+/).join(' ');
}

/** Hex public key of a phrase key (the phrase member of a social account). */
export function phrasePublicKeyHex(keypair: Keypair): string {
  return toHex(keypair.getPublicKey().toRawBytes());
}

export function getAppRedirectUri(): string {
  const uri = process.env.NEXT_PUBLIC_APP_REDIRECT_URI?.trim();
  if (uri) return uri;
  if (typeof window !== 'undefined') return window.location.origin;
  return 'http://localhost:3000';
}

/** The phrase key's secret (bech32), handed to the opener on popup completion only. */
export function exportSigningKey(keypair: Keypair): string {
  return keypair.getSecretKey();
}

/**
 * Sign a UTF-8 message with a phrase key. Returns a base64 SimpleSignature
 * (`flag || signature || public key`), as the salt service expects.
 */
export async function signMessage(keypair: Keypair, message: string): Promise<string> {
  const sigBytes = await keypair.sign(new TextEncoder().encode(message));
  const pubkeyBytes = keypair.getPublicKey().toRawBytes();
  const simpleSig = new Uint8Array(1 + sigBytes.length + pubkeyBytes.length);
  simpleSig[0] = keypair.getPublicKey().flag();
  simpleSig.set(sigBytes, 1);
  simpleSig.set(pubkeyBytes, 1 + sigBytes.length);
  let binary = '';
  for (let i = 0; i < simpleSig.length; i++) binary += String.fromCharCode(simpleSig[i]);
  return btoa(binary);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
