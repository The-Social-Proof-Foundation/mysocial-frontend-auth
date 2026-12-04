'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, Fingerprint, Plus, Wallet } from 'lucide-react';
import { BackgroundCells } from '@/components/ui/background-ripple-effect';
import { SparklesCore } from '@/components/ui/sparkles';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { Textarea } from '@/components/ui/textarea';
import { DERIVATION_PATH, exportSigningKey, normalizeMnemonic, phraseKeypair, signMessage } from '@/lib/wallet';
import { completeWalletAuthFlow, isSafeOrigin, type WalletAuthSuccess } from '@/lib/wallet-complete';
import { signInWithPhrase } from '@/lib/phrase-signin';
import { discoverPasskeyPrf } from '@/lib/passkey';
// import { recoverPasskeyAccount, handoffPasskeyAccount } from '@/lib/passkey-wallet';
import { readPasskeyVault, savePasskeyVault } from '@/lib/passkey-vault-store';
import { WEK_INFO, openVault, unwrapWek } from '@/lib/vault-crypto';
import { MNEMONIC_RECOVERY_INFO, fetchExistingVault, publishRootVault } from '@/lib/publish-vault';
import { getPendingAuthParams } from '@/lib/auth-actions';
import type { LoginParams } from '@/lib/params';

/** After a phrase sign-in: make sure the account's vault exists, then hand the session back. */
async function finishPhraseSignIn(data: WalletAuthSuccess, mnemonic: string) {
  if (!data.session_access_token) throw new Error('Could not complete sign in.');
  const address = data.user?.address;
  if (!address) throw new Error('Could not complete sign in.');
  const existing = await fetchExistingVault(data.session_access_token);
  if (!existing) {
    await publishRootVault({
      accessToken: data.session_access_token,
      address,
      plaintext: { kind: 'mnemonic', mnemonic, derivationPath: DERIVATION_PATH },
      recoveryPhrase: mnemonic,
      recoveryInfo: MNEMONIC_RECOVERY_INFO,
      sign: (message) => signMessage(mnemonic, message),
      usePasskey: false,
    });
  } else if (existing.credentialId && existing.prfWrappedWek && existing.prfSalt) {
    await savePasskeyVault(existing);
  }
  completeWalletAuthFlow(data, exportSigningKey(mnemonic), mnemonic);
}

export default function ImportWalletPage() {
  const [input, setInput] = useState('');
  const [pendingParams, setPendingParams] = useState<LoginParams | null | undefined>(undefined);
  const [isImporting, setIsImporting] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  // const [nativePasskeyBusy, setNativePasskeyBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    getPendingAuthParams().then(setPendingParams);
  }, []);

  const createWalletHref =
    pendingParams?.return_origin && isSafeOrigin(pendingParams.return_origin)
      ? `/create-wallet?return_origin=${encodeURIComponent(pendingParams.return_origin)}`
      : '/create-wallet';

  const handleImport = async () => {
    const trimmed = input.trim();
    if (!trimmed) return;

    setIsImporting(true);
    setError(null);

    try {
      const mnemonic = normalizeMnemonic(trimmed);
      phraseKeypair(mnemonic);

      const freshParams = await getPendingAuthParams();
      setPendingParams(freshParams);
      if (!freshParams) {
        setError('Please sign in from the app first.');
        return;
      }

      // A phrase that belongs to a Google/Apple account signs in to that account; a phrase with
      // no account becomes a phrase account.
      const data = await signInWithPhrase(mnemonic, freshParams.state, { registerIfMissing: true });
      await finishPhraseSignIn(data, mnemonic);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed');
    } finally {
      setIsImporting(false);
    }
  };

  // Native seedless passkey wallet — disabled; PRF restore only.
  // const handleNativePasskeySignIn = async () => {
  //   setIsImporting(true);
  //   setNativePasskeyBusy(true);
  //   setError(null);
  //   try {
  //     const freshParams = await getPendingAuthParams();
  //     setPendingParams(freshParams);
  //     if (!freshParams) {
  //       setError('Please sign in from the app first.');
  //       return;
  //     }
  //     const keypair = await recoverPasskeyAccount();
  //     handoffPasskeyAccount(keypair, freshParams);
  //   } catch (e) {
  //     setError(e instanceof Error ? e.message : 'Passkey sign-in failed');
  //   } finally {
  //     setIsImporting(false);
  //     setNativePasskeyBusy(false);
  //   }
  // };

  const handlePasskeySignIn = async () => {
    setIsImporting(true);
    setPasskeyBusy(true);
    setError(null);
    try {
      const freshParams = await getPendingAuthParams();
      setPendingParams(freshParams);
      if (!freshParams) {
        setError('Please sign in from the app first.');
        return;
      }

      const passkey = await discoverPasskeyPrf();
      if (!passkey) {
        setError('Passkey sign-in was cancelled.');
        return;
      }

      let record = await readPasskeyVault(passkey.credentialId);
      if (!record?.prfWrappedWek || !record.prfSalt) {
        const vaultRes = await fetch(
          `/api/wallet-vault/passkey?credentialId=${encodeURIComponent(passkey.credentialId)}`,
        );
        if (vaultRes.status === 404) {
          passkey.prfOutput.fill(0);
          setError('This passkey backup is not stored.');
          return;
        }
        if (!vaultRes.ok) {
          passkey.prfOutput.fill(0);
          setError('Could not load the wallet vault.');
          return;
        }
        const body = (await vaultRes.json()) as {
          address?: string;
          version?: number;
          credentialId?: string;
          prfSalt?: string;
          prfWrappedWek?: string;
          vault?: string;
        };
        if (!body.address || !body.prfSalt || !body.prfWrappedWek || !body.vault || !body.version) {
          passkey.prfOutput.fill(0);
          setError('This passkey backup is not stored.');
          return;
        }
        record = {
          version: body.version,
          address: body.address,
          credentialId: body.credentialId ?? passkey.credentialId,
          prfSalt: body.prfSalt,
          prfWrappedWek: body.prfWrappedWek,
          recoveryWrappedWek: '',
          recoveryKdfSalt: '',
          vault: body.vault,
        };
        await savePasskeyVault(record);
      }
      if (!record?.prfWrappedWek || !record.prfSalt) {
        passkey.prfOutput.fill(0);
        setError('This passkey backup is not stored.');
        return;
      }

      const wek = await unwrapWek(record.prfWrappedWek, record.prfSalt, passkey.prfOutput, WEK_INFO);
      passkey.prfOutput.fill(0);
      const plaintext = await openVault(record, wek);
      wek.fill(0);

      // Passkey -> vault -> phrase -> lookup -> the account's session.
      const data = await signInWithPhrase(plaintext.mnemonic, freshParams.state, { registerIfMissing: false });
      completeWalletAuthFlow(data, exportSigningKey(plaintext.mnemonic), plaintext.mnemonic);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Passkey sign-in failed');
    } finally {
      setIsImporting(false);
      setPasskeyBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-screen max-w-[100vw] flex-col overflow-x-hidden bg-background">
      <div
        className="absolute top-0 left-0 right-0 w-full h-[60vh] overflow-hidden z-0"
        style={{
          marginLeft: 'calc(-50vw + 50%)',
          marginRight: 'calc(-50vw + 50%)',
          width: '100vw',
          overflowX: 'hidden',
        }}
      >
        <BackgroundCells className="w-full h-full" />
      </div>

      <div
        className="absolute inset-0 w-full h-[75vh] -translate-y-[100px] z-[1]"
        style={{
          pointerEvents: 'none',
          maskImage:
            'radial-gradient(ellipse 80% 100% at center top, white 10%, white 30%, transparent 70%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 80% 100% at center top, white 10%, white 30%, transparent 70%)',
        }}
      >
        <SparklesCore
          background="transparent"
          minSize={0.35}
          maxSize={0.9}
          particleDensity={35}
          className="w-full h-full pt-12"
          particleColor={['#ffffff', '#f0f9ff', '#ecfdf5', '#22c55e', '#10b981', '#059669']}
          speed={2}
        />
      </div>

      <header className="sticky top-0 z-[100] w-full shrink-0 border-b border-white/10 bg-black/55 backdrop-blur-xl backdrop-saturate-150 supports-[backdrop-filter]:bg-black/40 pointer-events-auto">
        <div className="mx-auto flex min-h-14 max-w-6xl items-center px-4 pb-3 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-[var(--font-chakra-petch)] text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            Back
          </Link>
        </div>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center p-4 pb-8 pointer-events-none">
        <div className="flex w-full max-w-[420px] flex-col -translate-y-[min(14dvh,4.75rem)] sm:-translate-y-[min(16dvh,5.25rem)] pointer-events-auto">
        <div className="rounded-lg border border-border bg-card p-6 shadow-lg">
          <div className="space-y-6">
            <div className="flex flex-col items-center gap-2">
              <h1 className="font-chakra-petch text-2xl font-semibold text-center">
                Use Recovery Phrase
              </h1>
              <p className="text-xs font-[var(--font-chakra-petch)] text-muted-foreground text-center">
                Enter your 12-word recovery phrase to sign in to your account.
              </p>
            </div>

            <div className="space-y-2">
              <Textarea
                ref={textareaRef}
                placeholder="Enter your 12-word recovery phrase"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                className="min-h-[100px] font-space-grotesk text-sm transition-colors focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-white/22"
              />
              {error && (
                <p className="text-xs font-space-grotesk text-destructive">{error}</p>
              )}
            </div>

            {pendingParams === null && (
              <p className="text-xs font-[var(--font-chakra-petch)] text-muted-foreground text-center">
                Please sign in from the app first.
              </p>
            )}
            <Button
              className="w-full font-chakra-petch py-3"
              onClick={handleImport}
              disabled={isImporting || !input.trim() || pendingParams === null}
            >
              {isImporting && !passkeyBusy ? (
                <LoadingSpinner />
              ) : (
                <>
                  <Wallet className="mr-2 h-4 w-4" />
                  Sign Into Wallet
                </>
              )}
            </Button>

            <div className="flex flex-col items-center">
              <Button
                variant="ghost"
                className="w-full font-chakra-petch py-3 text-muted-foreground hover:bg-transparent hover:text-foreground"
                onClick={handlePasskeySignIn}
                disabled={isImporting || pendingParams === null}
              >
                {passkeyBusy ? (
                  <LoadingSpinner />
                ) : (
                  <>
                    <Fingerprint className="mr-2 h-4 w-4" />
                    Restore with passkey
                  </>
                )}
              </Button>

              <div className="flex w-full items-center py-3">
                <div className="flex-grow border-t border-white/20" />
                <span className="px-3 text-xs font-[var(--font-chakra-petch)] text-muted-foreground">Or</span>
                <div className="flex-grow border-t border-white/20" />
              </div>

              <Link
                href={createWalletHref}
                className="inline-flex items-center pt-1 text-xs font-[var(--font-chakra-petch)] text-muted-foreground transition-colors hover:text-foreground"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                Generate new account
              </Link>
            </div>
          </div>
        </div>
        {/* Native seedless passkey wallet — disabled; PRF restore only.
        <Button
          variant="ghost"
          className="mt-3 w-full font-chakra-petch py-3 text-muted-foreground hover:bg-transparent hover:text-foreground"
          onClick={() => void handleNativePasskeySignIn()}
          disabled={isImporting || pendingParams === null}
        >
          {nativePasskeyBusy ? (
            <LoadingSpinner />
          ) : (
            <>
              <Fingerprint className="mr-2 h-4 w-4" />
              Sign in with passkey
            </>
          )}
        </Button>
        */}
        </div>
      </div>
    </div>
  );
}
