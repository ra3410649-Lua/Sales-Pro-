import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Request, Response } from 'express';

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'salespro-mp-test-'));
const TEST_VAULT_PATH = path.join(TMP_DIR, 'vault.enc.json');
const TEST_ENC_KEY = crypto.randomBytes(32).toString('hex');

process.env['MP_VAULT_PATH'] = TEST_VAULT_PATH;
process.env['MP_TOKEN_ENCRYPTION_KEY'] = TEST_ENC_KEY;
process.env['MERCADO_PAGO_CLIENT_ID'] = 'test_client_id_123';
process.env['MERCADO_PAGO_CLIENT_SECRET'] = 'test_client_secret_456';
process.env['MERCADO_PAGO_WEBHOOK_SECRET'] = 'test_webhook_secret_789';
process.env['MERCADO_PAGO_ENV'] = 'sandbox';
process.env['APP_URL'] = 'https://salespro.test';

import {
  decryptSecret,
  deleteCompanyMpAccount,
  encryptSecret,
  findCompanyIdByMpUserId,
  getCompanyMpMeta,
  getCompanyMpTokens,
  getCompanyVerifiedPayments,
  getCompanyWebhookEvents,
  resetVaultCacheForTests,
  saveCompanyMpTokens,
} from './mpVault.ts';
import {
  getValidCompanyAccessToken,
  handleMpWebhook,
  verifyMercadoPagoWebhookSignature,
} from './mercadoPago.ts';

function makeMockRes() {
  let statusCode = 200;
  let body: unknown = undefined;
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      return res;
    },
    send(payload: unknown) {
      body = payload;
      return res;
    },
  } as unknown as Response;
  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body as Record<string, any>,
  };
}

function signWebhook(dataId: string, requestId: string, ts: string, secret: string): string {
  const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
  const v1 = crypto.createHmac('sha256', secret).update(manifest, 'utf8').digest('hex');
  return `ts=${ts},v1=${v1}`;
}

beforeEach(() => {
  if (fs.existsSync(TEST_VAULT_PATH)) fs.unlinkSync(TEST_VAULT_PATH);
  resetVaultCacheForTests();
});

after(() => {
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
});

test('AES-256-GCM encryption round-trip and tamper rejection', () => {
  const key = crypto.randomBytes(32);
  const plaintext = 'APP_USR-super-secret-oauth-token-12345';
  const blob = encryptSecret(plaintext, key);

  assert.ok(blob.ivHex && blob.tagHex && blob.ciphertextHex);
  assert.notEqual(blob.ciphertextHex, plaintext);
  assert.equal(decryptSecret(blob, key), plaintext);

  // Tampering ciphertext must throw authentication error
  const tampered = { ...blob, ciphertextHex: Buffer.from('tampered-data').toString('hex') };
  assert.throws(() => decryptSecret(tampered, key));

  // Wrong key must throw
  assert.throws(() => decryptSecret(blob, crypto.randomBytes(32)));
});

test('Multi-tenant vault isolates tokens per company and encrypts on disk', () => {
  saveCompanyMpTokens({
    companyId: 'comp_alpha',
    accessToken: 'TOKEN_ALPHA_SECRET',
    refreshToken: 'REFRESH_ALPHA_SECRET',
    expiresInSeconds: 3600,
    environment: 'sandbox',
    mpUserId: '100001',
    mpNickname: 'Loja Alpha',
    mpEmail: 'alpha@loja.test',
  });
  saveCompanyMpTokens({
    companyId: 'comp_beta',
    accessToken: 'TOKEN_BETA_SECRET',
    refreshToken: 'REFRESH_BETA_SECRET',
    expiresInSeconds: 3600,
    environment: 'sandbox',
    mpUserId: '200002',
    mpNickname: 'Loja Beta',
    mpEmail: 'beta@loja.test',
  });

  // Raw file on disk must never contain plaintext tokens
  const diskContents = fs.readFileSync(TEST_VAULT_PATH, 'utf8');
  assert.equal(diskContents.includes('TOKEN_ALPHA_SECRET'), false);
  assert.equal(diskContents.includes('REFRESH_ALPHA_SECRET'), false);
  assert.equal(diskContents.includes('TOKEN_BETA_SECRET'), false);

  // Each tenant reads only its own credentials
  assert.equal(getCompanyMpTokens('comp_alpha')?.accessToken, 'TOKEN_ALPHA_SECRET');
  assert.equal(getCompanyMpTokens('comp_beta')?.accessToken, 'TOKEN_BETA_SECRET');
  assert.equal(getCompanyMpTokens('comp_gamma'), null);

  // Global webhook routing finds tenant by mpUserId
  assert.equal(findCompanyIdByMpUserId('100001'), 'comp_alpha');
  assert.equal(findCompanyIdByMpUserId('200002'), 'comp_beta');
  assert.equal(findCompanyIdByMpUserId('999999'), null);

  // Deleting comp_alpha leaves comp_beta intact
  deleteCompanyMpAccount('comp_alpha');
  assert.equal(getCompanyMpMeta('comp_alpha'), null);
  assert.equal(getCompanyMpTokens('comp_beta')?.accessToken, 'TOKEN_BETA_SECRET');
});

test('Automatic refresh_token rotation updates expired access token', async () => {
  saveCompanyMpTokens({
    companyId: 'comp_refresh',
    accessToken: 'EXPIRED_TOKEN',
    refreshToken: 'VALID_REFRESH_TOKEN',
    expiresInSeconds: 10, // inside proactive 5-minute refresh window
    environment: 'sandbox',
    mpUserId: '300003',
    mpNickname: 'Loja Refresh',
  });

  const origFetch = globalThis.fetch;
  let refreshCalled = false;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    assert.equal(u, 'https://api.mercadopago.com/oauth/token');
    refreshCalled = true;
    const body = JSON.parse(String(init?.body || '{}')) as Record<string, string>;
    assert.equal(body.grant_type, 'refresh_token');
    assert.equal(body.refresh_token, 'VALID_REFRESH_TOKEN');
    assert.equal(body.client_id, 'test_client_id_123');
    return new Response(
      JSON.stringify({
        access_token: 'NEW_ACCESS_TOKEN_999',
        refresh_token: 'NEW_REFRESH_TOKEN_999',
        expires_in: 21600,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const token = await getValidCompanyAccessToken('comp_refresh');
    assert.equal(refreshCalled, true);
    assert.equal(token, 'NEW_ACCESS_TOKEN_999');
    assert.equal(getCompanyMpTokens('comp_refresh')?.refreshToken, 'NEW_REFRESH_TOKEN_999');
    assert.ok(getCompanyMpMeta('comp_refresh')?.lastRefreshAt);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Webhook validates HMAC, resolves company by user_id, and deduplicates repeat events', async () => {
  saveCompanyMpTokens({
    companyId: 'comp_wh',
    accessToken: 'WH_ACCESS_TOKEN',
    refreshToken: 'WH_REFRESH_TOKEN',
    expiresInSeconds: 3600,
    environment: 'sandbox',
    mpUserId: '445566',
    mpNickname: 'Loja Webhook',
  });

  // Invalid HMAC signature must be rejected
  assert.equal(
    verifyMercadoPagoWebhookSignature({
      xSignatureHeader: 'ts=1700000000,v1=deadbeef',
      xRequestIdHeader: 'req-1',
      dataId: '987654321',
      secret: 'test_webhook_secret_789',
    }),
    false,
  );

  const badReq = {
    headers: { 'x-signature': 'ts=1700000000,v1=invalid', 'x-request-id': 'req-bad' },
    query: {},
    body: { type: 'payment', user_id: 445566, data: { id: '987654321' } },
  } as unknown as Request;
  const badMock = makeMockRes();
  await handleMpWebhook(badReq, badMock.res);
  assert.equal(badMock.getStatus(), 401);

  // Valid signed webhook WITHOUT ?companyId= resolves comp_wh via user_id
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(url), 'https://api.mercadopago.com/v1/payments/987654321');
    const authHeader = (init?.headers as Record<string, string>)?.Authorization;
    assert.equal(authHeader, 'Bearer WH_ACCESS_TOKEN');
    return new Response(
      JSON.stringify({
        id: 987654321,
        status: 'approved',
        transaction_amount: 250,
        fee_details: [{ amount: 12.5 }],
        external_reference: 'sp_comp_wh_order1',
        payer: { email: 'cliente@exemplo.br' },
        date_approved: '2026-12-27T10:00:00.000Z',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const ts = '1735300000';
    const sig = signWebhook('987654321', 'req-ok-1', ts, 'test_webhook_secret_789');
    const goodReq = {
      headers: { 'x-signature': sig, 'x-request-id': 'req-ok-1' },
      query: {},
      body: { type: 'payment', user_id: 445566, data: { id: '987654321' } },
    } as unknown as Request;

    const first = makeMockRes();
    await handleMpWebhook(goodReq, first.res);
    assert.equal(first.getStatus(), 200);
    assert.equal(first.getBody().companyId, 'comp_wh');
    assert.equal(first.getBody().resolvedStatus, 'approved');
    assert.equal(first.getBody().duplicate, false);

    // Repeat delivery must be marked duplicate and NOT duplicate stored events
    const second = makeMockRes();
    await handleMpWebhook(goodReq, second.res);
    assert.equal(second.getStatus(), 200);
    assert.equal(second.getBody().duplicate, true);
    assert.equal(getCompanyWebhookEvents('comp_wh').length, 1);

    // Verified payment persisted for reconciliation
    const verified = getCompanyVerifiedPayments('comp_wh');
    assert.equal(verified.length, 1);
    assert.equal(verified[0].netAmount, 237.5);
    assert.equal(verified[0].status, 'approved');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('getEnvReadiness never leaks secrets and reports missing optional vars cleanly', async () => {
  const { getEnvReadiness } = await import('./envConfig.ts');
  const origFiscal = process.env['FISCAL_PROVIDER_TOKEN'];
  const origNodeEnv = process.env['NODE_ENV'];
  const origEncKey = process.env['MP_TOKEN_ENCRYPTION_KEY'];
  delete process.env['FISCAL_PROVIDER_TOKEN'];

  try {
    const report = getEnvReadiness();
    assert.equal(report.mercadoPagoOauthConfigured, true);
    assert.equal(report.fiscalProviderConfigured, false);
    assert.ok(report.missingOptionalVars.includes('FISCAL_PROVIDER_TOKEN'));
    const serialized = JSON.stringify(report);
    assert.equal(serialized.includes('test_client_secret_456'), false);
    assert.equal(serialized.includes('test_webhook_secret_789'), false);

    // Production mode must refuse encrypting without MP_TOKEN_ENCRYPTION_KEY
    process.env['NODE_ENV'] = 'production';
    delete process.env['MP_TOKEN_ENCRYPTION_KEY'];
    assert.throws(() => encryptSecret('sensitive-token-in-prod'));
  } finally {
    if (origFiscal === undefined) delete process.env['FISCAL_PROVIDER_TOKEN'];
    else process.env['FISCAL_PROVIDER_TOKEN'] = origFiscal;
    if (origNodeEnv === undefined) delete process.env['NODE_ENV'];
    else process.env['NODE_ENV'] = origNodeEnv;
    if (origEncKey === undefined) delete process.env['MP_TOKEN_ENCRYPTION_KEY'];
    else process.env['MP_TOKEN_ENCRYPTION_KEY'] = origEncKey;
  }
});
