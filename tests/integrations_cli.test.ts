import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApplicationContext } from '../src/main.ts';
import { IntegrationsService } from '../src/domain/integrations.ts';
import { buildOpenApiSpec } from '../src/adapters/openapi.ts';

test('IntegrationsService & OpenAPI: HMAC signature, API key lifecycle, template render', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-int-'));
  const ctx = createApplicationContext(path.join(dir, 'int.sqlite'), false);
  try {
    const svc = new IntegrationsService(ctx.storage.getDatabase());
    const sig = svc.signWebhookPayload('{"event":"invoice.posted"}', 'secret123');
    assert.equal(sig.length, 64);

    const key = svc.createApiKey('Test Key', 'READ', 30, 'u1');
    const verified = svc.verifyApiKey(key.rawKey);
    assert.equal(verified?.scope, 'READ');
    assert.equal(svc.verifyApiKey('invalid_key'), null);

    const msg = svc.renderMessageTemplate('Hello {{name}}, due {{amount}}', { name: 'Acme', amount: 'Rs. 100' });
    assert.equal(msg, 'Hello Acme, due Rs. 100');

    const spec = buildOpenApiSpec();
    assert.equal(spec.openapi, '3.0.3');
  } finally {
    ctx.storage.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

