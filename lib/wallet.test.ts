import { describe, expect, it } from 'vitest'

import { phraseKeypair, signMessage } from './wallet'

// Shared with myso-keys pq-social-account-vectors.json, myso-ts-sdks and mysocial-frontend.
const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const PHRASE_ADDRESS = '0x7611b857950ea5d6fd1033c82f87fe4b7ceaa077d6577ff9ca156ac9278fbb06'

const decode = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

describe('phrase keys', () => {
  it('the phrase key is ML-DSA-65 at the shared vector', () => {
    const keypair = phraseKeypair(MNEMONIC)
    expect(keypair.getKeyScheme()).toBe('MLDSA65')
    expect(keypair.toMySoAddress()).toBe(PHRASE_ADDRESS)
  })

  it('signMessage writes the ML-DSA-65 SimpleSignature layout', async () => {
    const pq = decode(await signMessage(phraseKeypair(MNEMONIC), 'hello'))
    expect(pq.length).toBe(1 + 3309 + 1952)
    expect(pq[0]).toBe(0x07)
  })

  it('rejects an invalid phrase', () => {
    expect(() => phraseKeypair('abandon abandon')).toThrow()
  })
})
