import { NextRequest, NextResponse } from 'next/server';
import { getAuthStateFromRequest, clearAuthState } from '@/lib/state';
import { phraseAccountSession, PhraseAccountError } from '@/lib/api';
import { validateAllowedClient } from '@/lib/allowed-clients';

/**
 * Phrase sign-in. `lookup` finds the account the phrase key belongs to (a Google/Apple account
 * or a phrase account) and signs in to it; `register` creates a phrase account.
 * The auth session (state cookie) is kept on a 404 lookup so the page can register next.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { mode, phrasePublicKey, signature, nonce, state } = body as {
      mode?: 'lookup' | 'register';
      phrasePublicKey?: string;
      signature?: string;
      nonce?: string;
      state?: string;
    };

    if ((mode !== 'lookup' && mode !== 'register') || !phrasePublicKey || !signature || !nonce || !state) {
      return NextResponse.json(
        { error: 'missing_params', message: 'Missing mode, phrasePublicKey, signature, nonce, or state' },
        { status: 400 }
      );
    }

    const authState = await getAuthStateFromRequest(request);
    if (!authState) {
      return NextResponse.json(
        { error: 'session_expired', message: 'Auth session expired or not found' },
        { status: 400 }
      );
    }
    if (authState.state !== state) {
      await clearAuthState();
      return NextResponse.json({ error: 'invalid_state', message: 'State mismatch' }, { status: 400 });
    }
    if (authState.provider !== 'none') {
      await clearAuthState();
      return NextResponse.json(
        { error: 'invalid_state', message: 'Phrase sign-in requires provider=none flow' },
        { status: 400 }
      );
    }

    const allowed = await validateAllowedClient(authState.client_id, authState.redirect_uri);
    if (!allowed.ok) {
      await clearAuthState();
      return NextResponse.json({ error: allowed.reason, message: 'Client not allowed' }, { status: 400 });
    }

    let result;
    try {
      result = await phraseAccountSession(mode, {
        phrasePublicKey,
        signature,
        nonce,
        clientId: authState.client_id,
      });
    } catch (err) {
      if (err instanceof PhraseAccountError && (err.status === 404 || err.status === 409)) {
        return NextResponse.json(
          { error: err.status === 404 ? 'no_account' : 'account_exists', message: err.message },
          { status: err.status }
        );
      }
      throw err;
    }

    await clearAuthState();

    return NextResponse.json({
      success: true,
      mode: authState.mode,
      code: result.address,
      session_access_token: result.session_access_token,
      ...(result.refresh_token != null && { refresh_token: result.refresh_token }),
      expires_in: result.expires_in,
      user: { address: result.address, accountKind: result.kind },
      state: authState.state,
      nonce: authState.nonce,
      clientId: authState.client_id,
      requestId: authState.request_id,
      redirectUri: authState.redirect_uri,
      returnOrigin: authState.return_origin,
    });
  } catch (err) {
    console.error('[auth/phrase-signin] failed:', err);
    const message = err instanceof Error ? err.message : 'Phrase sign-in failed';
    return NextResponse.json({ error: 'exchange_failed', message }, { status: 500 });
  }
}
