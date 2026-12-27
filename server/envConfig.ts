export type MpEnvironment = 'sandbox' | 'production';

const KNOWN_PLACEHOLDERS = new Set([
  'MY_GEMINI_API_KEY',
  'MY_APP_URL',
  'MY_MP_CLIENT_ID',
  'MY_MP_CLIENT_SECRET',
  'MY_MP_WEBHOOK_SECRET',
  'MY_MP_TOKEN_ENCRYPTION_KEY',
  'MY_FISCAL_PROVIDER_TOKEN',
]);

export function isRealEnvValue(raw: string | undefined, minLength = 1): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (trimmed.length < minLength) return false;
  return !KNOWN_PLACEHOLDERS.has(trimmed);
}

export function isProductionRuntime(): boolean {
  return process.env['NODE_ENV'] === 'production';
}

export function getConfiguredAppUrl(): string {
  const raw = process.env['APP_URL'];
  if (isRealEnvValue(raw)) {
    return raw!.trim().replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export function getConfiguredMpEnvironment(): MpEnvironment {
  const raw = (process.env['MERCADO_PAGO_ENV'] || 'sandbox').toLowerCase().trim();
  return raw === 'production' || raw === 'prod' ? 'production' : 'sandbox';
}

export function isGeminiOcrEnvConfigured(): boolean {
  return isRealEnvValue(process.env['GEMINI_API_KEY']);
}

export function isMpOauthEnvConfigured(): boolean {
  return (
    isRealEnvValue(process.env['MERCADO_PAGO_CLIENT_ID']) &&
    isRealEnvValue(process.env['MERCADO_PAGO_CLIENT_SECRET'])
  );
}

export function isMpWebhookEnvConfigured(): boolean {
  return isRealEnvValue(process.env['MERCADO_PAGO_WEBHOOK_SECRET']);
}

export function isMpEncryptionKeyEnvConfigured(): boolean {
  return isRealEnvValue(process.env['MP_TOKEN_ENCRYPTION_KEY'], 16);
}

export function isFiscalProviderEnvConfigured(): boolean {
  return isRealEnvValue(process.env['FISCAL_PROVIDER_TOKEN']);
}

export interface EnvReadinessReport {
  runtimeMode: 'development' | 'production';
  appUrlConfigured: boolean;
  geminiOcrConfigured: boolean;
  mercadoPagoEnv: MpEnvironment;
  mercadoPagoOauthConfigured: boolean;
  mercadoPagoWebhookConfigured: boolean;
  mercadoPagoEncryptionKeyConfigured: boolean;
  fiscalProviderConfigured: boolean;
  /** Optional platform variables still missing before enabling real external integrations in production. */
  missingOptionalVars: string[];
}

/**
 * Returns non-secret readiness flags only.
 * Never throws at startup so SalesPro always opens cleanly in development mode
 * even before external integration credentials are configured.
 */
export function getEnvReadiness(): EnvReadinessReport {
  const appUrlConfigured = isRealEnvValue(process.env['APP_URL']);
  const geminiOcrConfigured = isGeminiOcrEnvConfigured();
  const mercadoPagoOauthConfigured = isMpOauthEnvConfigured();
  const mercadoPagoWebhookConfigured = isMpWebhookEnvConfigured();
  const mercadoPagoEncryptionKeyConfigured = isMpEncryptionKeyEnvConfigured();
  const fiscalProviderConfigured = isFiscalProviderEnvConfigured();

  const missingOptionalVars: string[] = [];
  if (!isRealEnvValue(process.env['MERCADO_PAGO_CLIENT_ID'])) missingOptionalVars.push('MERCADO_PAGO_CLIENT_ID');
  if (!isRealEnvValue(process.env['MERCADO_PAGO_CLIENT_SECRET'])) missingOptionalVars.push('MERCADO_PAGO_CLIENT_SECRET');
  if (!mercadoPagoWebhookConfigured) missingOptionalVars.push('MERCADO_PAGO_WEBHOOK_SECRET');
  if (!mercadoPagoEncryptionKeyConfigured) missingOptionalVars.push('MP_TOKEN_ENCRYPTION_KEY');
  if (!fiscalProviderConfigured) missingOptionalVars.push('FISCAL_PROVIDER_TOKEN');

  return {
    runtimeMode: isProductionRuntime() ? 'production' : 'development',
    appUrlConfigured,
    geminiOcrConfigured,
    mercadoPagoEnv: getConfiguredMpEnvironment(),
    mercadoPagoOauthConfigured,
    mercadoPagoWebhookConfigured,
    mercadoPagoEncryptionKeyConfigured,
    fiscalProviderConfigured,
    missingOptionalVars,
  };
}
