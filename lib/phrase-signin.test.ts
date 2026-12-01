import { describe, expect, it } from 'vitest'

import { accountLookupMessage, phraseAccountMessage } from './account-messages'

// Must match myso-salt-service `security::account` byte for byte.
describe('account messages', () => {
  const pk = '656bc488c55e1264da1112f803da8e0a8f3b9988a9fdaa0c6fde7f5caa811c35'

  it('lookup', () => {
    expect(accountLookupMessage(pk, 'n1')).toBe(`mysocial/account-lookup/v1\n${pk}\nn1`)
  })

  it('phrase registration', () => {
    expect(phraseAccountMessage(pk, 'n1')).toBe(`mysocial/account-phrase/v1\n${pk}\nn1`)
  })
})
