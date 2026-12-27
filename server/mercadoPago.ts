import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import {
  getConfiguredAppUrl,
  getConfiguredMpEnvironment,
  isFiscalProviderEnvConfigured,
  isMpOauthEnvConfigured,
  isMpWebhookEnvConfigured,
  isProductionRuntime,
} from './envConfig.ts';
import {
  deleteCompanyMpAccount,
  findCompanyIdByMpUserId,
  getCompanyMpMeta,
  getCompanyMpTokens,
  getCompanyVerifiedPayments,
  getCompanyWebhookEvents,
  isEncryptionKeyConfigured,
  listConnectedMpCompaniesSummary,
  recordWebhookEventIdempotent,
  saveCompanyMpTokens,
  saveVerifiedPayment,
  updateCompanyMpMeta,
  type MpEnvironment,
} from './mpVault.ts';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const REFRESH_SKEW_MS = 5 * 60 * 1000; // Refresh proactively 5 minutes before expiry

export const MP_STATE_COOKIE = 'mp_oauth_state_nonce';

interface PendingMpState {
  companyId: string;
  nonceHash: string;
  expiresAt: number;
}

const g = globalThis as typeof globalThis & {
  __mpPendingStates?: Map<string, PendingMpState>;
};

const pendingStates = (g.__mpPendingStates ??= new Map());

export function getAppUrl(): string {
  return getConfiguredAppUrl();
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function getMpRedirectUri(): string {
  return `${getAppUrl()}/auth/callback`;
}

export function getMpGlobalWebhookUrl(): string {
  return `${getAppUrl()}/api/mp/webhooks`;
}

export function getMpCompanyWebhookUrl(companyId: string): string {
  return `${getAppUrl()}/api/mp/webhooks?companyId=${encodeURIComponent(companyId)}`;
}

export function getMpEnvironment(): MpEnvironment {
  return getConfiguredMpEnvironment();
}

export function isAllowedOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    if (originHeader === getExpectedOrigin()) return true;
    // Allow local dev server origin strictly outside production
    if (!isProductionRuntime() && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(originHeader)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isMpAppConfigured(): boolean {
  return isMpOauthEnvConfigured();
}

export function isMpWebhookSecretConfigured(): boolean {
  return isMpWebhookEnvConfigured();
}

export function isFiscalProviderConfigured(): boolean {
  return isFiscalProviderEnvConfigured();
}

function sha256Hex(val: string): string {
  return crypto.createHash('sha256').update(val, 'utf8').digest('hex');
}

function sanitizeCompanyId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128) return null;
  if (!/^[a-zA-Z0-9_\-]+$/.test(trimmed)) return null;
  return trimmed;
}

export function verifyMercadoPagoWebhookSignature(params: {
  xSignatureHeader?: string;
  xRequestIdHeader?: string;
  dataId?: string;
  secret?: string;
}): boolean {
  const { xSignatureHeader, xRequestIdHeader, dataId, secret } = params;
  if (!secret || !xSignatureHeader || !dataId) return false;

  const parts = xSignatureHeader.split(',').reduce<Record<string, string>>((acc, chunk) => {
    const [k, v] = chunk.split('=').map((s) => s.trim());
    if (k && v) acc[k] = v;
    return acc;
  }, {});

  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1) return false;

  const manifest = `id:${dataId};request-id:${xRequestIdHeader ?? ''};ts:${ts};`;
  const computed = crypto.createHmac('sha256', secret).update(manifest, 'utf8').digest('hex');
  const expectedBuf = Buffer.from(computed, 'utf8');
  const providedBuf = Buffer.from(v1.toLowerCase(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

function createOAuthState(companyId: string): { state: string; nonce: string } {
  const now = Date.now();
  for (const [k, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    companyId,
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { valid: boolean; companyId?: string } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const match =
    expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
  if (!match) return { valid: false };
  return { valid: true, companyId: entry.companyId };
}

export function renderMpOAuthCallbackHtml(success: boolean, message?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider: 'mercadopago' }
    : {
        type: 'OAUTH_AUTH_ERROR',
        provider: 'mercadopago',
        error: message || 'Não foi possível concluir a autorização com o Mercado Pago.',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Conta Mercado Pago conectada com sucesso! Esta janela será fechada automaticamente.'
    : 'Falha ao conectar conta Mercado Pago. Você pode fechar esta janela e tentar novamente.';

  return `<!doctype html>
<html lang="pt-BR">
  <head><meta charset="utf-8" /><title>Mercado Pago OAuth</title></head>
  <body style="font-family:sans-serif;padding:24px;color:#0f172a;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
  maxAge: 600_000,
};

/**
 * Automatically refreshes a tenant's Mercado Pago OAuth token using the stored
 * encrypted Refresh Token and persists rotated tokens back into the vault.
 */
export async function refreshCompanyMpToken(companyId: string): Promise<string | null> {
  const tokens = getCompanyMpTokens(companyId);
  if (!tokens?.refreshToken) {
    updateCompanyMpMeta(companyId, {
      status: 'error',
      lastError: 'Token expirado e sem Refresh Token disponível. Reconecte a conta Mercado Pago.',
    });
    return null;
  }

  if (!isMpAppConfigured()) {
    updateCompanyMpMeta(companyId, {
      status: 'error',
      lastError: 'Credenciais da plataforma (MERCADO_PAGO_CLIENT_ID / CLIENT_SECRET) ausentes para renovar token.',
    });
    return null;
  }

  try {
    const resp = await fetch('https://api.mercadopago.com/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        client_id: process.env['MERCADO_PAGO_CLIENT_ID'] || '',
        client_secret: process.env['MERCADO_PAGO_CLIENT_SECRET'] || '',
        grant_type: 'refresh_token',
        refresh_token: tokens.refreshToken,
      }),
    });

    if (!resp.ok) {
      updateCompanyMpMeta(companyId, {
        status: 'error',
        lastError: `Falha ao renovar token OAuth automaticamente (HTTP ${resp.status}). Reconecte a conta.`,
      });
      return null;
    }

    const json = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      user_id?: number | string;
      expires_in?: number;
    };

    if (!json.access_token) {
      updateCompanyMpMeta(companyId, {
        status: 'error',
        lastError: 'Resposta de renovação do Mercado Pago não trouxe novo access_token.',
      });
      return null;
    }

    saveCompanyMpTokens({
      companyId,
      environment: getMpEnvironment(),
      accessToken: json.access_token,
      refreshToken: json.refresh_token ?? tokens.refreshToken,
      mpUserId: json.user_id !== undefined ? String(json.user_id) : undefined,
      expiresInSeconds: json.expires_in,
      isRefresh: true,
    });
    return json.access_token;
  } catch (err) {
    console.error(`Erro ao renovar token MP da empresa ${companyId}:`, err);
    updateCompanyMpMeta(companyId, {
      status: 'error',
      lastError: 'Erro de comunicação ao tentar renovar token junto ao Mercado Pago.',
    });
    return null;
  }
}

export async function getValidCompanyAccessToken(companyId: string): Promise<string | null> {
  const meta = getCompanyMpMeta(companyId);
  const tokens = getCompanyMpTokens(companyId);
  if (!meta || !tokens?.accessToken) return null;

  if (meta.expiresAt && meta.expiresAt - Date.now() <= REFRESH_SKEW_MS && tokens.refreshToken) {
    const refreshed = await refreshCompanyMpToken(companyId);
    if (refreshed) return refreshed;
  }

  return tokens.accessToken;
}

async function mpFetchWithAutoRefresh(
  companyId: string,
  url: string,
  init: RequestInit = {},
): Promise<globalThis.Response | null> {
  let token = await getValidCompanyAccessToken(companyId);
  if (!token) return null;

  const makeHeaders = (bearer: string) => ({
    ...((init.headers as Record<string, string>) || {}),
    Authorization: `Bearer ${bearer}`,
  });

  let resp = await fetch(url, { ...init, headers: makeHeaders(token) });
  if (resp.status === 401) {
    const refreshed = await refreshCompanyMpToken(companyId);
    if (refreshed) {
      token = refreshed;
      resp = await fetch(url, { ...init, headers: makeHeaders(token) });
    }
  }
  return resp;
}

function buildStatusPayload(companyId: string) {
  const meta = getCompanyMpMeta(companyId);
  const connected = Boolean(meta && meta.status === 'connected');
  return {
    companyId,
    oauthAppConfigured: isMpAppConfigured(),
    webhookSecretConfigured: isMpWebhookSecretConfigured(),
    encryptionKeyConfigured: isEncryptionKeyConfigured(),
    environment: getMpEnvironment(),
    connected,
    connectionState: meta?.status ?? 'disconnected',
    mpUserId: meta?.mpUserId,
    mpNickname: meta?.mpNickname,
    mpEmail: meta?.mpEmail,
    connectedAt: meta?.connectedAt,
    expiresAt: meta?.expiresAt,
    lastRefreshAt: meta?.lastRefreshAt,
    lastTestedAt: meta?.lastTestedAt,
    lastError: meta?.lastError,
    callbackUrl: getMpRedirectUri(),
    webhookUrl: getMpCompanyWebhookUrl(companyId),
    globalWebhookUrl: getMpGlobalWebhookUrl(),
    webhookEvents: getCompanyWebhookEvents(companyId, 30),
    verifiedPayments: getCompanyVerifiedPayments(companyId),
  };
}

export function handleGetMpPlatformStatus(_req: Request, res: Response): void {
  const summaries = listConnectedMpCompaniesSummary();
  res.json({
    environment: getMpEnvironment(),
    oauthAppConfigured: isMpAppConfigured(),
    webhookSecretConfigured: isMpWebhookSecretConfigured(),
    encryptionKeyConfigured: isEncryptionKeyConfigured(),
    callbackUrl: getMpRedirectUri(),
    globalWebhookUrl: getMpGlobalWebhookUrl(),
    connectedCompaniesCount: summaries.filter((s) => s.status === 'connected').length,
    companies: summaries.map((s) => ({
      companyId: s.companyId,
      status: s.status,
      environment: s.environment,
      mpUserId: s.mpUserId,
      mpNickname: s.mpNickname,
      connectedAt: s.connectedAt,
      lastRefreshAt: s.lastRefreshAt,
      lastTestedAt: s.lastTestedAt,
      lastError: s.lastError,
    })),
  });
}

export function handleGetMpOAuthUrl(req: Request, res: Response): void {
  const companyId = sanitizeCompanyId(req.query.companyId);
  if (!companyId) {
    res.status(400).json({ error: 'Identificador da empresa (companyId) inválido ou ausente.' });
    return;
  }

  if (!isMpAppConfigured()) {
    res.status(503).json({
      error:
        'As credenciais da plataforma SalesPro (MERCADO_PAGO_CLIENT_ID e MERCADO_PAGO_CLIENT_SECRET) ainda não estão configuradas em Settings > Secrets.',
      callbackUrl: getMpRedirectUri(),
    });
    return;
  }

  if (isProductionRuntime() && !isEncryptionKeyConfigured()) {
    res.status(503).json({
      error:
        'MP_TOKEN_ENCRYPTION_KEY precisa estar configurada em produção para criptografar os tokens OAuth das empresas com segurança.',
      callbackUrl: getMpRedirectUri(),
    });
    return;
  }

  const { state, nonce } = createOAuthState(companyId);
  res.cookie(MP_STATE_COOKIE, nonce, STATE_COOKIE_OPTIONS);

  const authUrl = new URL('https://auth.mercadopago.com.br/authorization');
  authUrl.searchParams.set('client_id', process.env['MERCADO_PAGO_CLIENT_ID'] || '');
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('platform_id', 'mp');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('redirect_uri', getMpRedirectUri());

  res.json({
    url: authUrl.toString(),
    redirectUri: getMpRedirectUri(),
    environment: getMpEnvironment(),
  });
}

export async function handleMpOAuthCallback(req: Request, res: Response): Promise<void> {
  const oauthError = typeof req.query.error === 'string' ? req.query.error : undefined;
  const code = typeof req.query.code === 'string' ? req.query.code : undefined;
  const state = typeof req.query.state === 'string' ? req.query.state : undefined;
  const cookieNonce =
    typeof req.cookies?.[MP_STATE_COOKIE] === 'string' ? req.cookies[MP_STATE_COOKIE] : undefined;

  res.clearCookie(MP_STATE_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
  });

  if (oauthError) {
    res.status(400).send(renderMpOAuthCallbackHtml(false, `Autorização recusada: ${oauthError}`));
    return;
  }

  if (!code) {
    res.status(400).send(renderMpOAuthCallbackHtml(false, 'Código de autorização ausente.'));
    return;
  }

  const stateCheck = consumeOAuthState(state, cookieNonce);
  if (!stateCheck.valid || !stateCheck.companyId) {
    res
      .status(400)
      .send(renderMpOAuthCallbackHtml(false, 'Validação de segurança (state) expirada ou inválida.'));
    return;
  }

  try {
    const tokenResp = await fetch('https://api.mercadopago.com/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        client_secret: process.env['MERCADO_PAGO_CLIENT_SECRET'] || '',
        client_id: process.env['MERCADO_PAGO_CLIENT_ID'] || '',
        grant_type: 'authorization_code',
        code,
        redirect_uri: getMpRedirectUri(),
      }),
    });

    if (!tokenResp.ok) {
      res
        .status(400)
        .send(renderMpOAuthCallbackHtml(false, 'O Mercado Pago recusou a troca do código OAuth.'));
      return;
    }

    const tokenJson = (await tokenResp.json()) as {
      access_token?: string;
      refresh_token?: string;
      user_id?: number | string;
      expires_in?: number;
    };

    if (!tokenJson.access_token) {
      res
        .status(400)
        .send(renderMpOAuthCallbackHtml(false, 'Token de acesso não retornado pelo Mercado Pago.'));
      return;
    }

    let nickname: string | undefined;
    let email: string | undefined;
    try {
      const meResp = await fetch('https://api.mercadopago.com/users/me', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      if (meResp.ok) {
        const me = (await meResp.json()) as { nickname?: string; email?: string };
        nickname = me.nickname;
        email = me.email;
      }
    } catch {
      // Optional account profile lookup
    }

    saveCompanyMpTokens({
      companyId: stateCheck.companyId,
      environment: getMpEnvironment(),
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token,
      mpUserId: tokenJson.user_id !== undefined ? String(tokenJson.user_id) : undefined,
      mpNickname: nickname,
      mpEmail: email,
      expiresInSeconds: tokenJson.expires_in,
      isRefresh: false,
    });

    res.status(200).send(renderMpOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Erro OAuth callback Mercado Pago:', err);
    res
      .status(500)
      .send(renderMpOAuthCallbackHtml(false, 'Erro interno ao trocar credenciais OAuth.'));
  }
}

export function handleGetMpStatus(req: Request, res: Response): void {
  const companyId = sanitizeCompanyId(req.query.companyId);
  if (!companyId) {
    res.status(400).json({ error: 'companyId inválido.' });
    return;
  }
  res.json(buildStatusPayload(companyId));
}

export async function handleTestMpConnection(req: Request, res: Response): Promise<void> {
  if (!isAllowedOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Origem da requisição não autorizada.' });
    return;
  }
  const companyId = sanitizeCompanyId(req.body?.companyId);
  if (!companyId) {
    res.status(400).json({ error: 'companyId inválido.' });
    return;
  }

  const meta = getCompanyMpMeta(companyId);
  if (!meta) {
    res.status(404).json({
      ok: false,
      error: 'Esta empresa não possui conta Mercado Pago conectada.',
      status: buildStatusPayload(companyId),
    });
    return;
  }

  try {
    const resp = await mpFetchWithAutoRefresh(companyId, 'https://api.mercadopago.com/users/me');
    if (!resp) {
      res.status(503).json({
        ok: false,
        error: 'Não foi possível obter um token válido. Reconecte a conta Mercado Pago.',
        status: buildStatusPayload(companyId),
      });
      return;
    }

    const nowIso = new Date().toISOString();
    if (!resp.ok) {
      updateCompanyMpMeta(companyId, {
        status: 'error',
        lastTestedAt: nowIso,
        lastError: `Mercado Pago retornou HTTP ${resp.status} ao testar a conexão.`,
      });
      res.status(resp.status).json({
        ok: false,
        error: `Falha ao validar conexão com o Mercado Pago (HTTP ${resp.status}).`,
        status: buildStatusPayload(companyId),
      });
      return;
    }

    const me = (await resp.json()) as { id?: number | string; nickname?: string; email?: string };
    updateCompanyMpMeta(companyId, {
      status: 'connected',
      mpUserId: me.id !== undefined ? String(me.id) : meta.mpUserId,
      mpNickname: me.nickname ?? meta.mpNickname,
      mpEmail: me.email ?? meta.mpEmail,
      lastTestedAt: nowIso,
      lastError: undefined,
    });

    res.json({
      ok: true,
      message: `Conexão validada com sucesso (${me.nickname || me.email || me.id || 'Conta Mercado Pago'}).`,
      status: buildStatusPayload(companyId),
    });
  } catch {
    updateCompanyMpMeta(companyId, {
      status: 'error',
      lastTestedAt: new Date().toISOString(),
      lastError: 'Falha de rede ao consultar API do Mercado Pago.',
    });
    res.status(500).json({
      ok: false,
      error: 'Falha de comunicação com o Mercado Pago.',
      status: buildStatusPayload(companyId),
    });
  }
}

export function handleMpDisconnect(req: Request, res: Response): void {
  if (!isAllowedOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Origem da requisição não autorizada.' });
    return;
  }
  const companyId = sanitizeCompanyId(req.body?.companyId);
  if (!companyId) {
    res.status(400).json({ error: 'companyId inválido.' });
    return;
  }
  deleteCompanyMpAccount(companyId);
  res.json({ ok: true, status: buildStatusPayload(companyId) });
}

export async function handleCreateMpCharge(req: Request, res: Response): Promise<void> {
  if (!isAllowedOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Origem da requisição não autorizada.' });
    return;
  }

  const companyId = sanitizeCompanyId(req.body?.companyId);
  if (!companyId) {
    res.status(400).json({ error: 'companyId inválido.' });
    return;
  }

  const token = await getValidCompanyAccessToken(companyId);
  if (!token) {
    res.status(503).json({
      error:
        'Esta empresa ainda não conectou uma conta Mercado Pago via OAuth (ou o token expirou). Conecte a conta para gerar cobranças reais.',
    });
    return;
  }

  const amount = Number(req.body?.amount);
  const method = req.body?.method === 'checkout_pro' ? 'checkout_pro' : 'pix';
  const description =
    typeof req.body?.description === 'string'
      ? req.body.description.slice(0, 140)
      : 'Cobrança SalesPro ERP';
  const customerEmail =
    typeof req.body?.customerEmail === 'string' ? req.body.customerEmail.trim() : '';
  const idempotencyKey =
    typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.length >= 4
      ? req.body.idempotencyKey.slice(0, 80)
      : crypto.randomUUID();
  const externalRef =
    typeof req.body?.externalReference === 'string' && req.body.externalReference.trim()
      ? req.body.externalReference.trim().slice(0, 80)
      : idempotencyKey;

  if (!Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ error: 'Valor da cobrança deve ser maior que zero.' });
    return;
  }

  const env = getMpEnvironment();
  try {
    if (method === 'pix') {
      const mpResp = await mpFetchWithAutoRefresh(companyId, 'https://api.mercadopago.com/v1/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          transaction_amount: Math.round(amount * 100) / 100,
          description,
          payment_method_id: 'pix',
          external_reference: externalRef,
          payer: { email: customerEmail || 'cliente@empresa.com.br' },
          notification_url: getMpCompanyWebhookUrl(companyId),
        }),
      });

      if (!mpResp) {
        res.status(503).json({ error: 'Token Mercado Pago indisponível para esta empresa.' });
        return;
      }

      const payload = (await mpResp.json()) as Record<string, any>;
      if (!mpResp.ok) {
        res.status(mpResp.status).json({
          error: payload?.message || 'Erro ao gerar cobrança Pix no Mercado Pago.',
        });
        return;
      }

      const feeDetails = Array.isArray(payload.fee_details) ? payload.fee_details : [];
      const feeAmount = feeDetails.reduce((acc: number, f: any) => acc + (Number(f.amount) || 0), 0);
      res.json({
        ok: true,
        environment: env,
        charge: {
          externalPaymentId: String(payload.id),
          status: payload.status || 'pending',
          feeAmount: Math.round(feeAmount * 100) / 100,
          netAmount: Math.round((amount - feeAmount) * 100) / 100,
          qrCode: payload.point_of_interaction?.transaction_data?.qr_code,
          qrCodeBase64: payload.point_of_interaction?.transaction_data?.qr_code_base64,
        },
      });
      return;
    }

    // Checkout Pro (Card / Pix / Boleto hosted securely by Mercado Pago)
    const prefResp = await mpFetchWithAutoRefresh(
      companyId,
      'https://api.mercadopago.com/checkout/preferences',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            {
              title: description,
              quantity: 1,
              unit_price: Math.round(amount * 100) / 100,
              currency_id: 'BRL',
            },
          ],
          payer: customerEmail ? { email: customerEmail } : undefined,
          external_reference: externalRef,
          notification_url: getMpCompanyWebhookUrl(companyId),
        }),
      },
    );

    if (!prefResp) {
      res.status(503).json({ error: 'Token Mercado Pago indisponível para esta empresa.' });
      return;
    }

    const prefPayload = (await prefResp.json()) as Record<string, any>;
    if (!prefResp.ok) {
      res.status(prefResp.status).json({
        error: prefPayload?.message || 'Erro ao criar link Checkout Pro.',
      });
      return;
    }

    const checkoutUrl =
      env === 'sandbox'
        ? prefPayload.sandbox_init_point || prefPayload.init_point
        : prefPayload.init_point || prefPayload.sandbox_init_point;

    res.json({
      ok: true,
      environment: env,
      charge: {
        externalPaymentId: String(prefPayload.id),
        status: 'pending',
        feeAmount: 0,
        netAmount: Math.round(amount * 100) / 100,
        checkoutUrl,
      },
    });
  } catch (err) {
    console.error('Erro /api/mp/charges:', err);
    res.status(500).json({ error: 'Falha ao comunicar com a API oficial do Mercado Pago.' });
  }
}

export async function handleGetMpChargeStatus(req: Request, res: Response): Promise<void> {
  const companyId = sanitizeCompanyId(req.query.companyId);
  const paymentId = typeof req.params.paymentId === 'string' ? req.params.paymentId.trim() : '';
  if (!companyId || !/^\d+$/.test(paymentId)) {
    res.status(400).json({ error: 'Parâmetros companyId ou paymentId inválidos.' });
    return;
  }

  try {
    const mpResp = await mpFetchWithAutoRefresh(
      companyId,
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`,
    );
    if (!mpResp) {
      res.status(503).json({ error: 'Conta Mercado Pago não conectada para esta empresa.' });
      return;
    }
    const payload = (await mpResp.json()) as Record<string, any>;
    if (!mpResp.ok) {
      res.status(mpResp.status).json({
        error: payload?.message || 'Não foi possível consultar pagamento no Mercado Pago.',
      });
      return;
    }

    const feeDetails = Array.isArray(payload.fee_details) ? payload.fee_details : [];
    const feeAmount = feeDetails.reduce((acc: number, f: any) => acc + (Number(f.amount) || 0), 0);
    const total = Number(payload.transaction_amount) || 0;
    const netAmount = Math.round((total - feeAmount) * 100) / 100;

    saveVerifiedPayment({
      companyId,
      externalPaymentId: String(payload.id),
      status: String(payload.status || 'pending'),
      amount: total,
      feeAmount: Math.round(feeAmount * 100) / 100,
      netAmount,
      externalReference: typeof payload.external_reference === 'string' ? payload.external_reference : undefined,
      payerEmail: typeof payload.payer?.email === 'string' ? payload.payer.email : undefined,
      dateApproved: typeof payload.date_approved === 'string' ? payload.date_approved : undefined,
      updatedAt: new Date().toISOString(),
      verifiedByServer: true,
    });

    res.json({
      ok: true,
      verifiedByServer: true,
      externalPaymentId: String(payload.id),
      status: payload.status,
      amount: total,
      feeAmount: Math.round(feeAmount * 100) / 100,
      netAmount,
      dateApproved: payload.date_approved,
    });
  } catch (err) {
    console.error('Erro consulta MP:', err);
    res.status(500).json({ error: 'Falha ao consultar status no servidor do Mercado Pago.' });
  }
}

export async function handleListMpTransactions(req: Request, res: Response): Promise<void> {
  const companyId = sanitizeCompanyId(req.query.companyId);
  if (!companyId) {
    res.status(400).json({ error: 'companyId inválido.' });
    return;
  }

  try {
    const mpResp = await mpFetchWithAutoRefresh(
      companyId,
      'https://api.mercadopago.com/v1/payments/search?sort=date_created&criteria=desc&limit=30',
    );
    if (!mpResp) {
      res.status(503).json({
        error: 'Conta Mercado Pago não conectada para esta empresa.',
        transactions: [],
      });
      return;
    }

    const payload = (await mpResp.json()) as { results?: Array<Record<string, any>>; message?: string };
    if (!mpResp.ok) {
      res.status(mpResp.status).json({
        error: payload?.message || 'Não foi possível buscar transações no Mercado Pago.',
        transactions: [],
      });
      return;
    }

    const transactions = (Array.isArray(payload.results) ? payload.results : []).map((p) => {
      const feeDetails = Array.isArray(p.fee_details) ? p.fee_details : [];
      const feeAmount = feeDetails.reduce((acc: number, f: any) => acc + (Number(f.amount) || 0), 0);
      const amount = Number(p.transaction_amount) || 0;
      return {
        externalPaymentId: String(p.id),
        description: p.description || 'Pagamento Mercado Pago',
        status: p.status || 'pending',
        method: p.payment_method_id || p.payment_type_id || '—',
        payerEmail: p.payer?.email || undefined,
        externalReference: p.external_reference || undefined,
        amount,
        feeAmount: Math.round(feeAmount * 100) / 100,
        netAmount: Math.round((amount - feeAmount) * 100) / 100,
        dateCreated: p.date_created,
        dateApproved: p.date_approved,
      };
    });

    res.json({ ok: true, transactions });
  } catch (err) {
    console.error('Erro /api/mp/transactions:', err);
    res.status(500).json({ error: 'Falha ao consultar histórico no Mercado Pago.' });
  }
}

export async function handleRefundMpCharge(req: Request, res: Response): Promise<void> {
  if (!isAllowedOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Origem da requisição não autorizada.' });
    return;
  }

  const companyId = sanitizeCompanyId(req.body?.companyId);
  const paymentId = typeof req.body?.externalPaymentId === 'string' ? req.body.externalPaymentId.trim() : '';
  const amount = req.body?.amount !== undefined ? Number(req.body.amount) : undefined;

  if (!companyId || !/^\d+$/.test(paymentId)) {
    res.status(400).json({ error: 'companyId ou externalPaymentId inválido.' });
    return;
  }

  try {
    const mpResp = await mpFetchWithAutoRefresh(
      companyId,
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}/refunds`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Idempotency-Key': `refund_${companyId}_${paymentId}_${amount ?? 'full'}`,
        },
        body: JSON.stringify(amount && amount > 0 ? { amount: Math.round(amount * 100) / 100 } : {}),
      },
    );

    if (!mpResp) {
      res.status(503).json({ error: 'Conta Mercado Pago não conectada para esta empresa.' });
      return;
    }

    const payload = (await mpResp.json()) as Record<string, any>;
    if (!mpResp.ok) {
      res.status(mpResp.status).json({
        error: payload?.message || 'Erro ao solicitar estorno no Mercado Pago.',
      });
      return;
    }

    saveVerifiedPayment({
      companyId,
      externalPaymentId: paymentId,
      status: 'refunded',
      amount: amount ?? 0,
      feeAmount: 0,
      netAmount: 0,
      updatedAt: new Date().toISOString(),
      verifiedByServer: true,
    });

    res.json({ ok: true, refundId: payload.id, status: payload.status });
  } catch (err) {
    console.error('Erro refund MP:', err);
    res.status(500).json({ error: 'Falha ao processar estorno junto ao Mercado Pago.' });
  }
}

export async function handleMpWebhook(req: Request, res: Response): Promise<void> {
  const dataId =
    typeof req.body?.data?.id === 'string' || typeof req.body?.data?.id === 'number'
      ? String(req.body.data.id)
      : typeof req.query['data.id'] === 'string'
        ? req.query['data.id']
        : '';

  const secret = process.env['MERCADO_PAGO_WEBHOOK_SECRET'];
  if (!isMpWebhookSecretConfigured()) {
    res.status(503).json({ error: 'MERCADO_PAGO_WEBHOOK_SECRET não configurado no servidor.' });
    return;
  }

  const signatureValid = verifyMercadoPagoWebhookSignature({
    xSignatureHeader: typeof req.headers['x-signature'] === 'string' ? req.headers['x-signature'] : undefined,
    xRequestIdHeader: typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'] : undefined,
    dataId,
    secret,
  });

  if (!signatureValid) {
    res.status(401).json({ error: 'Assinatura de webhook Mercado Pago inválida.' });
    return;
  }

  // Resolve tenant company either from ?companyId= or from Mercado Pago seller user_id stored in vault
  const queryCompanyId = sanitizeCompanyId(req.query.companyId);
  const mpUserId =
    typeof req.body?.user_id === 'string' || typeof req.body?.user_id === 'number'
      ? String(req.body.user_id)
      : undefined;
  const companyId = queryCompanyId ?? findCompanyIdByMpUserId(mpUserId) ?? 'unmatched';

  const eventType = typeof req.body?.type === 'string' ? req.body.type : 'payment';
  let resolvedStatus = 'received_unverified_token';
  let amount: number | undefined;
  let feeAmount: number | undefined;
  let netAmount: number | undefined;
  let externalReference: string | undefined;
  let dateApproved: string | undefined;

  if (companyId !== 'unmatched' && /^\d+$/.test(dataId)) {
    try {
      const checkResp = await mpFetchWithAutoRefresh(
        companyId,
        `https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`,
      );
      if (checkResp?.ok) {
        const pay = (await checkResp.json()) as Record<string, any>;
        resolvedStatus = String(pay.status || 'unknown');
        const feeDetails = Array.isArray(pay.fee_details) ? pay.fee_details : [];
        feeAmount = Math.round(
          feeDetails.reduce((acc: number, f: any) => acc + (Number(f.amount) || 0), 0) * 100,
        ) / 100;
        amount = Number(pay.transaction_amount) || 0;
        netAmount = Math.round((amount - feeAmount) * 100) / 100;
        externalReference = typeof pay.external_reference === 'string' ? pay.external_reference : undefined;
        dateApproved = typeof pay.date_approved === 'string' ? pay.date_approved : undefined;

        saveVerifiedPayment({
          companyId,
          externalPaymentId: dataId,
          status: resolvedStatus,
          amount,
          feeAmount,
          netAmount,
          externalReference,
          payerEmail: typeof pay.payer?.email === 'string' ? pay.payer.email : undefined,
          dateApproved,
          updatedAt: new Date().toISOString(),
          verifiedByServer: true,
        });
      }
    } catch {
      resolvedStatus = 'lookup_failed';
    }
  }

  const idemKey = `${companyId}:${dataId}:${resolvedStatus}`;
  const { duplicate } = recordWebhookEventIdempotent({
    id: `wh_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    companyId,
    provider: 'mercadopago',
    eventType,
    externalPaymentId: dataId,
    signatureValid: true,
    resolvedStatus,
    processedAt: new Date().toISOString(),
    idempotencyKey: idemKey,
    amount,
    feeAmount,
    netAmount,
    externalReference,
    dateApproved,
  });

  res.status(200).json({ ok: true, idempotent: true, duplicate, companyId, resolvedStatus });
}

export function handleGetFiscalProviderStatus(_req: Request, res: Response): void {
  res.json({
    providerConfigured: isFiscalProviderConfigured(),
    supportedDocs: ['commercial_receipt', 'payment_receipt', 'nfce', 'nfe', 'nfse'],
    message: isFiscalProviderConfigured()
      ? 'Provedor fiscal configurado no servidor.'
      : 'Nenhum serviço fiscal autorizado (SEFAZ/Prefeitura) está conectado. Apenas recibos e comprovantes comerciais não fiscais podem ser emitidos localmente.',
  });
}
