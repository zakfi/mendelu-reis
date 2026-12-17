import { describe, expect, it } from 'vitest';
import { sealSessionToken, unsealSessionToken } from '../server/sessions.js';

describe('Encrypted 30-day session persistence', () => {
  it('seals and unseals a session payload with AES-256-GCM', () => {
    const token = sealSessionToken({
      id: 'sess-123',
      uisAuth: 'super-secret-uis-auth-cookie',
      login: 'xnovak',
      activeStudiumId: '142857',
      activeObdobiId: '245',
    });

    expect(token).not.toContain('super-secret-uis-auth-cookie');
    const decoded = unsealSessionToken(token);
    expect(decoded).toEqual({
      id: 'sess-123',
      uisAuth: 'super-secret-uis-auth-cookie',
      login: 'xnovak',
      activeStudiumId: '142857',
      activeObdobiId: '245',
    });
  });

  it('rejects tampered or invalid tokens', () => {
    const token = sealSessionToken({ id: 'sess-1', uisAuth: 'abc' });
    const tampered = token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA');
    expect(unsealSessionToken(tampered)).toBeNull();
    expect(unsealSessionToken('not-a-valid-token')).toBeNull();
  });
});
