'use client';

import { discoverPasskeyPrf } from '@/lib/passkey';
import { readPasskeyVault, savePasskeyVault } from '@/lib/passkey-vault-store';
import { signInWithPhrase } from '@/lib/phrase-signin';
import { WEK_INFO, openVault, unwrapWek, type EncryptedVault } from '@/lib/vault-crypto';
import { exportSigningKey } from '@/lib/wallet';
import { completeWalletAuthFlow } from '@/lib/wallet-complete';

export class PasskeySignInError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PasskeySignInError';
  }
}

async function vaultForCredential(credentialId: string): Promise<EncryptedVault> {
  const cached = await readPasskeyVault(credentialId);
  if (cached?.prfWrappedWek && cached.prfSalt) return cached;
  const res = await fetch(`/api/wallet-vault/passkey?credentialId=${encodeURIComponent(credentialId)}`);
  if (res.status === 404) throw new PasskeySignInError('This passkey isn’t linked to an account.');
  if (!res.ok) throw new PasskeySignInError('Could not load your account. Try again.');
  const body = (await res.json()) as {
    address?: string;
    version?: number;
    credentialId?: string;
    prfSalt?: string;
    prfWrappedWek?: string;
    vault?: string;
  };
  if (!body.address || !body.prfSalt || !body.prfWrappedWek || !body.vault || !body.version) {
    throw new PasskeySignInError('This passkey isn’t linked to an account.');
  }
  const record: EncryptedVault = {
    version: body.version,
    address: body.address,
    credentialId: body.credentialId ?? credentialId,
    prfSalt: body.prfSalt,
    prfWrappedWek: body.prfWrappedWek,
    recoveryWrappedWek: '',
    recoveryKdfSalt: '',
    vault: body.vault,
  };
  await savePasskeyVault(record);
  return record;
}

export async function signInWithPasskey(state: string): Promise<void> {
  const passkey = await discoverPasskeyPrf();
  if (!passkey) throw new PasskeySignInError('Passkey sign-in was cancelled.');
  let mnemonic: string;
  try {
    const record = await vaultForCredential(passkey.credentialId);
    if (!record.prfWrappedWek || !record.prfSalt) throw new PasskeySignInError('This passkey isn’t linked to an account.');
    const wek = await unwrapWek(record.prfWrappedWek, record.prfSalt, passkey.prfOutput, WEK_INFO);
    try {
      mnemonic = (await openVault(record, wek)).mnemonic;
    } finally {
      wek.fill(0);
    }
  } finally {
    passkey.prfOutput.fill(0);
  }
  const { data, keypair } = await signInWithPhrase(mnemonic, state, { registerIfMissing: false });
  completeWalletAuthFlow(data, exportSigningKey(keypair), mnemonic);
}
