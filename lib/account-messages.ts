// Account signature messages. Must match myso-salt-service `security::account` byte for byte.

/** Signed by the phrase key to find its account (must match myso-salt-service). */
export function accountLookupMessage(phrasePublicKey: string, nonce: string): string {
  return `mysocial/account-lookup/v1\n${phrasePublicKey}\n${nonce}`;
}

/** Signed by the phrase key to register a phrase account (must match myso-salt-service). */
export function phraseAccountMessage(phrasePublicKey: string, nonce: string): string {
  return `mysocial/account-phrase/v1\n${phrasePublicKey}\n${nonce}`;
}
