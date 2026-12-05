'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Fingerprint } from 'lucide-react';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import {
  buildLoginUrl,
  buildLoginUrlFromParams,
  isDirectLoginEnabled,
} from '@/lib/build-login-url';
import { getConfiguredProviders } from '@/lib/providers';
import { getPendingAuthParams } from '@/lib/auth-actions';
import { signInWithPasskey } from '@/lib/passkey-signin';
import { isSafeOrigin, STORAGE_KEY } from '@/lib/wallet-complete';
import type { AuthProvider, LoginParams } from '@/lib/params';

const PROVIDER_LABELS: Record<AuthProvider, string> = {
  google: 'Google',
  apple: 'Apple',
};

const PROVIDER_LOGOS: Record<AuthProvider, string> = {
  google: '/google.svg',
  apple: '/apple.svg',
};

export function LoginWalletModal() {
  const [navigating, setNavigating] = useState<AuthProvider | null>(null);
  const [pendingParams, setPendingParams] = useState<LoginParams | null>(null);
  const [pendingParamsLoaded, setPendingParamsLoaded] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);

  const directLoginEnabled = isDirectLoginEnabled();
  const configuredProviders = getConfiguredProviders();
  const pickerEnabled = directLoginEnabled || !!pendingParams;

  useEffect(() => {
    getPendingAuthParams().then((params) => {
      setPendingParams(params);
      setPendingParamsLoaded(true);
      if (params?.return_origin && isSafeOrigin(params.return_origin)) {
        try {
          sessionStorage.setItem(STORAGE_KEY, params.return_origin);
        } catch {
          // ignore storage errors
        }
      }
    });
  }, []);

  const withReturnOrigin = (path: string) => {
    if (!pendingParams?.return_origin || !isSafeOrigin(pendingParams.return_origin)) return path;
    const sep = path.includes('?') ? '&' : '?';
    return `${path}${sep}return_origin=${encodeURIComponent(pendingParams.return_origin)}`;
  };

  const handleSocialLogin = (provider: AuthProvider) => {
    const url = pendingParams
      ? buildLoginUrlFromParams(pendingParams, provider)
      : buildLoginUrl(provider);
    if (url) {
      setNavigating(provider);
      window.location.href = url;
    }
  };

  const handlePasskeySignIn = async () => {
    if (!pendingParams) return;
    setPasskeyBusy(true);
    setPasskeyError(null);
    try {
      await signInWithPasskey(pendingParams.state);
    } catch (e) {
      setPasskeyError(e instanceof Error ? e.message : 'Passkey sign-in failed');
    } finally {
      setPasskeyBusy(false);
    }
  };

  if (!pendingParamsLoaded) {
    return (
      <div className="flex flex-col items-center gap-0 pointer-events-auto">
        <Image src="/logo.svg" alt="MySocial" width={58} height={58} priority />
        <LoadingSpinner className="mt-[25vh]" tone="foreground" />
      </div>
    );
  }

  if (!pickerEnabled) {
    return (
      <div className="flex flex-col items-center gap-0 pointer-events-auto">
        <Image src="/logo.svg" alt="MySocial" width={58} height={58} priority />
        <h1 className="text-muted-foreground text-base pt-4">Sign into the</h1>
        <p className="font-chakra-petch text-3xl font-medium text-foreground text-center max-w-md">
          MySocial Testnet
        </p>
        <p className="text-xs font-[var(--font-chakra-petch)] text-muted-foreground text-center max-w-sm mt-4">
          Set NEXT_PUBLIC_DEV_CLIENT_ID and NEXT_PUBLIC_DEV_CODE_CHALLENGE in .env to enable the login UI.
        </p>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col items-center gap-0 px-6 pointer-events-auto">
      <Image src="/logo.svg" alt="MySocial" width={58} height={58} priority />
      <div className="flex flex-col items-center gap-1">
        <h1 className="text-muted-foreground text-base pt-4">Sign into the</h1>
        <p className="font-chakra-petch text-3xl font-medium text-foreground text-center max-w-md">
          MySocial Testnet
        </p>
      </div>

      <div className="w-full max-w-[400px] space-y-2 pt-12">
        {pendingParams ? (
          <button
            type="button"
            onClick={() => void handlePasskeySignIn()}
            disabled={passkeyBusy || !!navigating}
            className="w-full h-11 flex items-center justify-center gap-4 rounded-md bg-button-hover border border-border text-white font-chakra-petch hover:bg-zinc-800/90 active:bg-button-surface active:border-zinc-800 transition-colors disabled:opacity-50"
          >
            {passkeyBusy ? (
              <LoadingSpinner className="h-5 w-5" tone="foreground" />
            ) : (
              <Fingerprint className="h-5 w-5 flex-shrink-0" aria-hidden />
            )}
            <span>Sign in with passkey</span>
          </button>
        ) : null}
        {configuredProviders.map((provider) => {
          const url = pendingParams
            ? buildLoginUrlFromParams(pendingParams, provider)
            : buildLoginUrl(provider);
          if (!url) return null;

          const label = `Login with ${PROVIDER_LABELS[provider]}`;
          const isNavigating = navigating === provider;

          return (
            <button
              key={provider}
              type="button"
              onClick={() => handleSocialLogin(provider)}
              disabled={!!navigating || passkeyBusy}
              className="w-full h-11 flex items-center justify-center gap-4 rounded-md bg-button-hover border border-border text-white font-chakra-petch hover:bg-zinc-800/90 active:bg-button-surface active:border-zinc-800 transition-colors disabled:opacity-50"
            >
              {isNavigating ? (
                <LoadingSpinner className="h-5 w-5" tone="foreground" />
              ) : (
                <Image
                  src={PROVIDER_LOGOS[provider]}
                  alt=""
                  width={provider === 'apple' ? 26 : 20}
                  height={provider === 'apple' ? 26 : 20}
                  className={provider === 'apple' ? 'flex-shrink-0 -mx-[3px]' : 'flex-shrink-0'}
                />
              )}
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {passkeyError ? (
        <p className="w-full max-w-[400px] pt-3 text-center text-xs font-[var(--font-chakra-petch)] text-destructive">
          {passkeyError}
        </p>
      ) : null}

      <div className="relative flex items-center w-full max-w-[400px] pt-6 pb-4">
        <div className="flex-grow border-t border-white/20" />
        <span className="px-3 text-xs font-[var(--font-chakra-petch)] text-muted-foreground">Or</span>
        <div className="flex-grow border-t border-white/20" />
      </div>

      {/* Recovery phrase sign-in; passkey restore and new accounts are offered from that page. */}
      <Link
        href={withReturnOrigin('/import-wallet')}
        className="group text-xs font-[var(--font-chakra-petch)] text-muted-foreground transition-colors hover:text-foreground"
      >
        Don&apos;t have a social account?{' '}
        <span className="text-blue-500 transition-colors group-hover:text-blue-400">Sign in.</span>
      </Link>
    </div>
  );
}
