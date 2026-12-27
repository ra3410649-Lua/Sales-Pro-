import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  isMpEncryptionKeyEnvConfigured,
  isProductionRuntime,
  type MpEnvironment,
} from './envConfig.ts';

export type { MpEnvironment };
export type MpConnectionState = 'connected' | 'disconnected' | 'error';

export interface EncryptedBlob {
  ivHex: string;
  tagHex: string;
  ciphertextHex: string;
}

export interface StoredMpAccountMeta {
  companyId: string;
  status: MpConnectionState;
  environment: MpEnvironment;
  mpUserId?: string;
  mpNickname?: string;
  mpEmail?: string;
  connectedAt?: string;
  updatedAt: string;
  expiresAt?: number;
  lastRefreshAt?: string;
  lastTestedAt?: string;
  lastError?: string;
}

export interface StoredMpAccountRecord extends StoredMpAccountMeta {
  encryptedAccessToken?: EncryptedBlob;
  encryptedRefreshToken?: EncryptedBlob;
}

export interface DecryptedMpTokens {
  accessToken: string;
  refreshToken?: string;
}

export interface ServerWebhookEvent {
  id: string;
  companyId: string;
  provider: 'mercadopago';
  eventType: string;
  externalPaymentId: string;
  signatureValid: boolean;
  resolvedStatus: string;
  processedAt: string;
  idempotencyKey: string;
  amount?: number;
  feeAmount?: number;
  netAmount?: number;
  externalReference?: string;
  dateApproved?: string;
}

export interface ServerVerifiedPaymentRecord {
  companyId: string;
  externalPaymentId: string;
  status: string;
  amount: number;
  feeAmount: number;
  netAmount: number;
  externalReference?: string;
  payerEmail?: string;
  dateApproved?: string;
  updatedAt: string;
  verifiedByServer: true;
}

interface PersistedVaultData {
  version: 1;
  accounts: Record<string, StoredMpAccountRecord>;
  webhookEvents: ServerWebhookEvent[];
  processedEventKeys: string[];
  verifiedPayments: Record<string, ServerVerifiedPaymentRecord>;
}

const MAX_WEBHOOK_LOGS = 500;
const MAX_PROCESSED_KEYS = 5000;
const MAX_VERIFIED_PAYMENTS = 2000;

const g = globalThis as typeof globalThis & {
  __mpEphemeralVaultKey?: Buffer;
  __mpVaultLoadedPath?: string;
  __mpVaultData?: PersistedVaultData;
};

export function getMpVaultPath(): string {
  return process.env['MP_VAULT_PATH'] || path.resolve(process.cwd(), 'server', 'data', 'mp-vault.enc.json');
}

export function isEncryptionKeyConfigured(): boolean {
  return isMpEncryptionKeyEnvConfigured();
}

function getVaultKey(): Buffer {
  const raw = process.env['MP_TOKEN_ENCRYPTION_KEY']?.trim();
  if (isMpEncryptionKeyEnvConfigured() && raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      return Buffer.from(raw, 'hex');
    }
    return crypto.scryptSync(raw, 'salespro-mp-vault-v1', 32);
  }
  if (isProductionRuntime()) {
    throw new Error(
      'MP_TOKEN_ENCRYPTION_KEY não configurada em produção. Defina uma chave forte (64 caracteres hexadecimais ou frase >= 16 caracteres) antes de armazenar tokens OAuth.',
    );
  }
  if (!g.__mpEphemeralVaultKey) {
    // Ephemeral fallback strictly for local/preview development before Secret configuration.
    g.__mpEphemeralVaultKey = crypto.randomBytes(32);
  }
  return g.__mpEphemeralVaultKey;
}

export function encryptSecret(plaintext: string, customKey?: Buffer): EncryptedBlob {
  const key = customKey ?? getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ivHex: iv.toString('hex'),
    tagHex: tag.toString('hex'),
    ciphertextHex: encrypted.toString('hex'),
  };
}

export function decryptSecret(blob: EncryptedBlob, customKey?: Buffer): string {
  const key = customKey ?? getVaultKey();
  const iv = Buffer.from(blob.ivHex, 'hex');
  const tag = Buffer.from(blob.tagHex, 'hex');
  const ciphertext = Buffer.from(blob.ciphertextHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

function createEmptyVault(): PersistedVaultData {
  return {
    version: 1,
    accounts: {},
    webhookEvents: [],
    processedEventKeys: [],
    verifiedPayments: {},
  };
}

function ensureLoaded(): PersistedVaultData {
  const vaultPath = getMpVaultPath();
  if (g.__mpVaultData && g.__mpVaultLoadedPath === vaultPath) {
    return g.__mpVaultData;
  }

  let data = createEmptyVault();
  try {
    if (fs.existsSync(vaultPath)) {
      const raw = fs.readFileSync(vaultPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedVaultData>;
      if (parsed && parsed.version === 1) {
        data = {
          version: 1,
          accounts: parsed.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {},
          webhookEvents: Array.isArray(parsed.webhookEvents) ? parsed.webhookEvents : [],
          processedEventKeys: Array.isArray(parsed.processedEventKeys) ? parsed.processedEventKeys : [],
          verifiedPayments:
            parsed.verifiedPayments && typeof parsed.verifiedPayments === 'object'
              ? parsed.verifiedPayments
              : {},
        };
      }
    }
  } catch (err) {
    console.error('Aviso ao carregar cofre criptografado Mercado Pago:', err);
  }

  g.__mpVaultData = data;
  g.__mpVaultLoadedPath = vaultPath;
  return data;
}

function persistVault(data: PersistedVaultData): void {
  const vaultPath = getMpVaultPath();
  try {
    const dir = path.dirname(vaultPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    const tmpPath = `${vaultPath}.tmp.${process.pid}`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, vaultPath);
  } catch (err) {
    console.error('Erro ao persistir cofre criptografado Mercado Pago:', err);
  }
}

export function resetVaultCacheForTests(): void {
  g.__mpVaultData = undefined;
  g.__mpVaultLoadedPath = undefined;
}

export function saveCompanyMpTokens(params: {
  companyId: string;
  environment: MpEnvironment;
  accessToken: string;
  refreshToken?: string;
  mpUserId?: string;
  mpNickname?: string;
  mpEmail?: string;
  expiresInSeconds?: number;
  isRefresh?: boolean;
}): StoredMpAccountMeta {
  const data = ensureLoaded();
  const existing = data.accounts[params.companyId];
  const nowIso = new Date().toISOString();

  const record: StoredMpAccountRecord = {
    companyId: params.companyId,
    status: 'connected',
    environment: params.environment,
    mpUserId: params.mpUserId ?? existing?.mpUserId,
    mpNickname: params.mpNickname ?? existing?.mpNickname,
    mpEmail: params.mpEmail ?? existing?.mpEmail,
    connectedAt: params.isRefresh ? (existing?.connectedAt ?? nowIso) : nowIso,
    updatedAt: nowIso,
    expiresAt: params.expiresInSeconds ? Date.now() + params.expiresInSeconds * 1000 : existing?.expiresAt,
    lastRefreshAt: params.isRefresh ? nowIso : existing?.lastRefreshAt,
    lastTestedAt: existing?.lastTestedAt,
    lastError: undefined,
    encryptedAccessToken: encryptSecret(params.accessToken),
    encryptedRefreshToken: params.refreshToken
      ? encryptSecret(params.refreshToken)
      : existing?.encryptedRefreshToken,
  };

  data.accounts[params.companyId] = record;
  persistVault(data);
  return toPublicMeta(record);
}

export function getCompanyMpMeta(companyId: string): StoredMpAccountMeta | null {
  const data = ensureLoaded();
  const record = data.accounts[companyId];
  return record ? toPublicMeta(record) : null;
}

export function getCompanyMpTokens(companyId: string): DecryptedMpTokens | null {
  const data = ensureLoaded();
  const record = data.accounts[companyId];
  if (!record?.encryptedAccessToken) return null;
  try {
    const accessToken = decryptSecret(record.encryptedAccessToken);
    const refreshToken = record.encryptedRefreshToken
      ? decryptSecret(record.encryptedRefreshToken)
      : undefined;
    return { accessToken, refreshToken };
  } catch {
    // Key changed or corrupted ciphertext — flag error state without leaking secrets
    record.status = 'error';
    record.lastError =
      'Não foi possível descriptografar os tokens desta empresa (verifique MP_TOKEN_ENCRYPTION_KEY e reconecte a conta).';
    record.updatedAt = new Date().toISOString();
    persistVault(data);
    return null;
  }
}

export function updateCompanyMpMeta(
  companyId: string,
  patch: Partial<Pick<StoredMpAccountMeta, 'status' | 'mpNickname' | 'mpEmail' | 'mpUserId' | 'lastTestedAt' | 'lastError'>>,
): StoredMpAccountMeta | null {
  const data = ensureLoaded();
  const record = data.accounts[companyId];
  if (!record) return null;
  Object.assign(record, patch, { updatedAt: new Date().toISOString() });
  persistVault(data);
  return toPublicMeta(record);
}

export function deleteCompanyMpAccount(companyId: string): void {
  const data = ensureLoaded();
  if (!data.accounts[companyId]) return;
  delete data.accounts[companyId];
  persistVault(data);
}

export function findCompanyIdByMpUserId(mpUserId: string | undefined): string | null {
  if (!mpUserId) return null;
  const data = ensureLoaded();
  for (const record of Object.values(data.accounts)) {
    if (record.mpUserId && record.mpUserId === mpUserId) {
      return record.companyId;
    }
  }
  return null;
}

export function listConnectedMpCompaniesSummary(): StoredMpAccountMeta[] {
  const data = ensureLoaded();
  return Object.values(data.accounts).map(toPublicMeta);
}

export function recordWebhookEventIdempotent(event: ServerWebhookEvent): { duplicate: boolean } {
  const data = ensureLoaded();
  if (data.processedEventKeys.includes(event.idempotencyKey)) {
    return { duplicate: true };
  }
  data.processedEventKeys.push(event.idempotencyKey);
  if (data.processedEventKeys.length > MAX_PROCESSED_KEYS) {
    data.processedEventKeys.splice(0, data.processedEventKeys.length - MAX_PROCESSED_KEYS);
  }
  data.webhookEvents.push(event);
  if (data.webhookEvents.length > MAX_WEBHOOK_LOGS) {
    data.webhookEvents.splice(0, data.webhookEvents.length - MAX_WEBHOOK_LOGS);
  }
  persistVault(data);
  return { duplicate: false };
}

export function getCompanyWebhookEvents(companyId: string, limit = 30): ServerWebhookEvent[] {
  const data = ensureLoaded();
  return data.webhookEvents
    .filter((e) => e.companyId === companyId)
    .slice(-limit)
    .reverse();
}

export function saveVerifiedPayment(payment: ServerVerifiedPaymentRecord): void {
  const data = ensureLoaded();
  const key = `${payment.companyId}:${payment.externalPaymentId}`;
  data.verifiedPayments[key] = payment;

  const keys = Object.keys(data.verifiedPayments);
  if (keys.length > MAX_VERIFIED_PAYMENTS) {
    keys.slice(0, keys.length - MAX_VERIFIED_PAYMENTS).forEach((k) => {
      delete data.verifiedPayments[k];
    });
  }
  persistVault(data);
}

export function getCompanyVerifiedPayments(companyId: string): ServerVerifiedPaymentRecord[] {
  const data = ensureLoaded();
  return Object.values(data.verifiedPayments)
    .filter((p) => p.companyId === companyId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function toPublicMeta(record: StoredMpAccountRecord): StoredMpAccountMeta {
  return {
    companyId: record.companyId,
    status: record.status,
    environment: record.environment,
    mpUserId: record.mpUserId,
    mpNickname: record.mpNickname,
    mpEmail: record.mpEmail,
    connectedAt: record.connectedAt,
    updatedAt: record.updatedAt,
    expiresAt: record.expiresAt,
    lastRefreshAt: record.lastRefreshAt,
    lastTestedAt: record.lastTestedAt,
    lastError: record.lastError,
  };
}
