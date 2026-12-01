'use client';

import { phrasePublicKeyHex, signMessage } from '@/lib/wallet';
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
  mnemonic: string,
  state: string,
): Promise<WalletAuthSuccess> {
  const phrasePublicKey = phrasePublicKeyHex(mnemonic);
  const nonce = await challenge();
  const message =
    mode === 'lookup' ? accountLookupMessage(phrasePublicKey, nonce) : phraseAccountMessage(phrasePublicKey, nonce);
  const signature = await signMessage(mnemonic, message);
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

/**
 * Sign in with a recovery phrase. The phrase key finds its account: a Google/Apple account it
 * is a member of, or a phrase account. With `registerIfMissing`, a phrase with no account
 * becomes a new phrase account; without it, a missing account is an error.
 */
export async function signInWithPhrase(
  mnemonic: string,
  state: string,
  options: { registerIfMissing: boolean },
): Promise<WalletAuthSuccess> {
  try {
    return await request('lookup', mnemonic, state);
  } catch (e) {
    if (e instanceof PhraseSignInError && e.code === 'no_account') {
      if (options.registerIfMissing) return request('register', mnemonic, state);
      throw new PhraseSignInError('no_account', "This phrase doesn't match an account.");
    }
    throw e;
  }
}

/** Register a brand-new phrase account (create-wallet). */
export function registerPhraseAccount(mnemonic: string, state: string): Promise<WalletAuthSuccess> {
  return request('register', mnemonic, state);
}
