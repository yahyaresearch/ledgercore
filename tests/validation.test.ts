import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sanitizeCsvCell, validatePayload, ValidationError } from '../src/adapters/validation.ts';

describe('schema validation & CSV formula injection sanitizer', () => {
  it('validates typed payloads and rejects invalid emails/GSTINs', () => {
    const clean = validatePayload<{ email: string; gstin: string; count: number }>(
      { email: ' user@test.com ', gstin: '29abcde1234f1z5', count: '3' },
      {
        email: { type: 'email', required: true },
        gstin: { type: 'gstin', required: true },
        count: { type: 'integer', min: 1, max: 10 },
      },
    );
    assert.equal(clean.email, 'user@test.com');
    assert.equal(clean.gstin, '29ABCDE1234F1Z5');
    assert.equal(clean.count, 3);

    assert.throws(
      () => validatePayload({ email: 'not-an-email' }, { email: { type: 'email', required: true } }),
      ValidationError,
    );
  });

  it('neutralizes spreadsheet formula prefixes in CSV cells', () => {
    assert.equal(sanitizeCsvCell('=CMD("calc")'), '"\'=CMD(""calc"")"');
    assert.equal(sanitizeCsvCell('+1234'), "'+1234");
    assert.equal(sanitizeCsvCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
    assert.equal(sanitizeCsvCell('Normal Text'), 'Normal Text');
  });
});

