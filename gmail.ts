const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export interface GmailHeader {
  name: string;
  value: string;
}

export interface GmailMessageBody {
  size?: number;
  data?: string;
}

export interface GmailMessagePart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: GmailMessageBody;
  parts?: GmailMessagePart[];
}

export interface GmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailMessagePart;
}

export interface GmailLabel {
  id: string;
  name: string;
  type?: 'system' | 'user' | string;
  messagesTotal?: number;
  messagesUnread?: number;
}

export interface GmailProfile {
  emailAddress: string;
  messagesTotal: number;
  threadsTotal: number;
  historyId?: string;
}

export interface ComposeEmailInput {
  to: string;
  cc?: string;
  subject: string;
  body: string;
  from?: string;
  inReplyTo?: string;
  references?: string;
  threadId?: string;
}

export class GmailApiError extends Error {
  readonly status: number;
  readonly reason: 'unauthorized' | 'forbidden' | 'network' | 'bad_request' | 'api_error';

  constructor(
    status: number,
    message: string,
    reason?: 'unauthorized' | 'forbidden' | 'network' | 'bad_request' | 'api_error',
  ) {
    super(message);
    this.name = 'GmailApiError';
    this.status = status;
    this.reason =
      reason ??
      (status === 401
        ? 'unauthorized'
        : status === 403
          ? 'forbidden'
          : status === 400
            ? 'bad_request'
            : 'api_error');
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  return new TextDecoder().decode(base64ToBytes(padded));
}

export function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export function encodeMimeHeader(value: string): string {
  const clean = sanitizeHeaderValue(value);
  if (!clean) return '';
  // Use RFC 2047 UTF-8 Base64 encoding when non-ASCII characters exist.
  const hasNonAscii = /[^\x20-\x7E]/.test(clean);
  if (!hasNonAscii) return clean;
  const b64 = bytesToBase64(new TextEncoder().encode(clean));
  return `=?UTF-8?B?${b64}?=`;
}

export function isValidEmailAddress(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || /[\r\n]/.test(trimmed)) return false;
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(trimmed);
}

export function parseRecipientList(input: string): string[] {
  return input
    .split(/[,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function buildRawRfc2822Message(params: ComposeEmailInput): string {
  const toList = parseRecipientList(params.to).map(sanitizeHeaderValue);
  if (toList.length === 0 || !toList.every(isValidEmailAddress)) {
    throw new GmailApiError(400, 'Informe ao menos um destinatário de e-mail válido.', 'bad_request');
  }

  const headers: string[] = [];
  if (params.from) {
    headers.push(`From: ${sanitizeHeaderValue(params.from)}`);
  }
  headers.push(`To: ${toList.join(', ')}`);

  if (params.cc?.trim()) {
    const ccList = parseRecipientList(params.cc).map(sanitizeHeaderValue);
    if (!ccList.every(isValidEmailAddress)) {
      throw new GmailApiError(400, 'Há um endereço inválido no campo Cc.', 'bad_request');
    }
    if (ccList.length > 0) {
      headers.push(`Cc: ${ccList.join(', ')}`);
    }
  }

  headers.push(`Subject: ${encodeMimeHeader(params.subject || '(Sem assunto)')}`);
  if (params.inReplyTo?.trim()) {
    headers.push(`In-Reply-To: ${sanitizeHeaderValue(params.inReplyTo)}`);
  }
  if (params.references?.trim()) {
    headers.push(`References: ${sanitizeHeaderValue(params.references)}`);
  }
  headers.push('MIME-Version: 1.0');
  headers.push('Content-Type: text/plain; charset="UTF-8"');
  headers.push('Content-Transfer-Encoding: base64');

  const bodyB64 = bytesToBase64(new TextEncoder().encode(params.body ?? ''));
  const wrappedBody = bodyB64.replace(/.{1,76}/g, '$&\r\n').trimEnd();

  const rawMime = `${headers.join('\r\n')}\r\n\r\n${wrappedBody}`;
  return encodeBase64Url(rawMime);
}

export function getHeader(headers: GmailHeader[] | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  const match = headers.find((h) => h.name.toLowerCase() === target);
  return match?.value ?? '';
}

function findPartByMime(part: GmailMessagePart | undefined, mimeType: string): GmailMessagePart | null {
  if (!part) return null;
  if (part.mimeType?.toLowerCase() === mimeType && part.body?.data) {
    return part;
  }
  if (part.parts) {
    for (const child of part.parts) {
      const found = findPartByMime(child, mimeType);
      if (found) return found;
    }
  }
  return null;
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractPlainTextBody(payload: GmailMessagePart | undefined): string {
  const plainPart = findPartByMime(payload, 'text/plain');
  if (plainPart?.body?.data) {
    try {
      return decodeBase64Url(plainPart.body.data);
    } catch {
      // Fallback below
    }
  }
  const htmlPart = findPartByMime(payload, 'text/html');
  if (htmlPart?.body?.data) {
    try {
      return htmlToPlainText(decodeBase64Url(htmlPart.body.data));
    } catch {
      return '';
    }
  }
  if (payload?.body?.data) {
    try {
      return decodeBase64Url(payload.body.data);
    } catch {
      return '';
    }
  }
  return '';
}

export function extractHtmlBody(payload: GmailMessagePart | undefined): string | null {
  const htmlPart = findPartByMime(payload, 'text/html');
  if (!htmlPart?.body?.data) return null;
  try {
    return decodeBase64Url(htmlPart.body.data);
  } catch {
    return null;
  }
}

export function formatGmailDate(internalDate?: string, fallbackDateHeader?: string): string {
  const ms = internalDate ? Number(internalDate) : Number.NaN;
  const date = Number.isFinite(ms) ? new Date(ms) : fallbackDateHeader ? new Date(fallbackDateHeader) : null;
  if (!date || Number.isNaN(date.getTime())) return fallbackDateHeader ?? '';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function extractEmailAddress(headerValue: string): string {
  const angle = headerValue.match(/<([^>]+)>/);
  if (angle?.[1]) return angle[1].trim();
  return headerValue.trim();
}

async function gmailFetch<T>(accessToken: string, path: string, init: RequestInit = {}): Promise<T> {
  if (!accessToken) {
    throw new GmailApiError(401, 'Sessão Google não conectada. Conecte sua conta para acessar o Gmail.', 'unauthorized');
  }

  let response: Response;
  try {
    response = await fetch(`${GMAIL_API_BASE}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new GmailApiError(0, 'Falha de rede ao comunicar com a API do Gmail.', 'network');
  }

  if (response.status === 204) {
    return undefined as T;
  }

  if (!response.ok) {
    let apiMessage = `Erro da API do Gmail (${response.status}).`;
    try {
      const payload = (await response.json()) as { error?: { message?: string } };
      if (payload?.error?.message) {
        apiMessage = payload.error.message;
      }
    } catch {
      // keep default message
    }
    if (response.status === 401) {
      throw new GmailApiError(401, 'Sua sessão do Gmail expirou. Reconecte sua conta Google.', 'unauthorized');
    }
    if (response.status === 403) {
      throw new GmailApiError(
        403,
        'Permissão insuficiente no Gmail. Reconecte sua conta e conceda as permissões solicitadas.',
        'forbidden',
      );
    }
    throw new GmailApiError(response.status, apiMessage);
  }

  return (await response.json()) as T;
}

export async function getGmailProfile(accessToken: string): Promise<GmailProfile> {
  return gmailFetch<GmailProfile>(accessToken, '/profile');
}

export async function listGmailLabels(accessToken: string): Promise<GmailLabel[]> {
  const data = await gmailFetch<{ labels?: GmailLabel[] }>(accessToken, '/labels');
  return data.labels ?? [];
}

export async function getGmailMessage(
  accessToken: string,
  messageId: string,
  format: 'full' | 'metadata' = 'full',
): Promise<GmailMessage> {
  const params = new URLSearchParams({ format });
  if (format === 'metadata') {
    for (const h of ['From', 'To', 'Cc', 'Subject', 'Date', 'Message-ID', 'References']) {
      params.append('metadataHeaders', h);
    }
  }
  return gmailFetch<GmailMessage>(accessToken, `/messages/${encodeURIComponent(messageId)}?${params.toString()}`);
}

export async function listGmailMessages(
  accessToken: string,
  options: { labelIds?: string[]; q?: string; maxResults?: number; pageToken?: string } = {},
): Promise<{ messages: GmailMessage[]; nextPageToken?: string; resultSizeEstimate?: number }> {
  const params = new URLSearchParams();
  params.set('maxResults', String(options.maxResults ?? 20));
  if (options.q?.trim()) {
    params.set('q', options.q.trim());
  }
  if (options.pageToken) {
    params.set('pageToken', options.pageToken);
  }
  if (options.labelIds?.length) {
    for (const labelId of options.labelIds) {
      params.append('labelIds', labelId);
    }
  }

  const list = await gmailFetch<{
    messages?: Array<{ id: string; threadId: string }>;
    nextPageToken?: string;
    resultSizeEstimate?: number;
  }>(accessToken, `/messages?${params.toString()}`);

  const refs = list.messages ?? [];
  if (refs.length === 0) {
    return { messages: [], nextPageToken: list.nextPageToken, resultSizeEstimate: list.resultSizeEstimate ?? 0 };
  }

  const messages = await Promise.all(
    refs.map((ref) => getGmailMessage(accessToken, ref.id, 'metadata')),
  );
  return {
    messages,
    nextPageToken: list.nextPageToken,
    resultSizeEstimate: list.resultSizeEstimate,
  };
}

export async function sendGmailMessage(accessToken: string, input: ComposeEmailInput): Promise<GmailMessage> {
  const raw = buildRawRfc2822Message(input);
  return gmailFetch<GmailMessage>(accessToken, '/messages/send', {
    method: 'POST',
    body: JSON.stringify({
      raw,
      ...(input.threadId ? { threadId: input.threadId } : {}),
    }),
  });
}

export async function saveGmailDraft(
  accessToken: string,
  input: ComposeEmailInput,
): Promise<{ id: string; message: GmailMessage }> {
  const raw = buildRawRfc2822Message(input);
  return gmailFetch<{ id: string; message: GmailMessage }>(accessToken, '/drafts', {
    method: 'POST',
    body: JSON.stringify({
      message: {
        raw,
        ...(input.threadId ? { threadId: input.threadId } : {}),
      },
    }),
  });
}

export async function trashGmailMessage(accessToken: string, messageId: string): Promise<GmailMessage> {
  return gmailFetch<GmailMessage>(accessToken, `/messages/${encodeURIComponent(messageId)}/trash`, {
    method: 'POST',
  });
}

export async function deleteGmailMessagePermanently(accessToken: string, messageId: string): Promise<void> {
  await gmailFetch<void>(accessToken, `/messages/${encodeURIComponent(messageId)}`, {
    method: 'DELETE',
  });
}

export async function modifyGmailMessageLabels(
  accessToken: string,
  messageId: string,
  changes: { addLabelIds?: string[]; removeLabelIds?: string[] },
): Promise<GmailMessage> {
  return gmailFetch<GmailMessage>(accessToken, `/messages/${encodeURIComponent(messageId)}/modify`, {
    method: 'POST',
    body: JSON.stringify(changes),
  });
}
