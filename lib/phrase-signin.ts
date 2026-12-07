'use client';

import type { Keypair } from '@socialproof/myso/cryptography';

import { phraseKeypair, phrasePublicKeyHex, signMessage } from '@/lib/wallet';
import type { WalletAuthSuccess } from '@/lib/wallet-complete';
import { accountLookupMessage, phraseAccountMessage } from '@/lib/account-messages';

export { accountLookupMessage, phraseAccountMessage };

export class PhraseSignInError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'PhraseSignInError';
  }
}

async function challenge(): Promise<string> {
  const res = await fetch('/api/account/challenge', { method: 'POST' });
  if (!res.ok) throw new Error('Could not start sign-in. Try again.');
  const body = (await res.json()) as { nonce?: string };
  if (!body.nonce) throw new Error('Sign-in challenge was empty.');
  return body.nonce;
}

async function request(
  mode: 'lookup' | 'register',
  keypair: Keypair,
  state: string,
): Promise<WalletAuthSuccess> {
  const phrasePublicKey = phrasePublicKeyHex(keypair);
  const nonce = await challenge();
  const message =
    mode === 'lookup' ? accountLookupMessage(phrasePublicKey, nonce) : phraseAccountMessage(phrasePublicKey, nonce);
  const signature = await signMessage(keypair, message);
  const res = await fetch('/api/auth/phrase-signin', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, phrasePublicKey, signature, nonce, state }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new PhraseSignInError(data.error ?? 'failed', data.message ?? 'Sign-in failed');
  }
  return data as WalletAuthSuccess;
}

function isNoAccount(e: unknown): boolean {
  return e instanceof PhraseSignInError && e.code === 'no_account';
}

/**
 * Sign in with a recovery phrase. The phrase's ML-DSA-65 key finds its account: a Google/Apple
 * account it is a member of, or a phrase account. With `registerIfMissing`, a phrase with no
 * account becomes a new phrase account; without it, a missing account is an error. Returns the
 * phrase key, which the opener signs with.
 */
export async function signInWithPhrase(
  mnemonic: string,
  state: string,
  options: { registerIfMissing: boolean },
): Promise<{ data: WalletAuthSuccess; keypair: Keypair }> {
  const keypair = phraseKeypair(mnemonic);
  try {
    return { data: await request('lookup', keypair, state), keypair };
  } catch (e) {
    if (!isNoAccount(e)) throw e;
  }
  if (options.registerIfMissing) return registerPhraseAccount(mnemonic, state);
  throw new PhraseSignInError('no_account', "This phrase doesn't match an account.");
}

/** Register a brand-new phrase account (create-wallet). */
export async function registerPhraseAccount(
  mnemonic: string,
  state: string,
): Promise<{ data: WalletAuthSuccess; keypair: Keypair }> {
  const keypair = phraseKeypair(mnemonic);
  return { data: await request('register', keypair, state), keypair };
}
