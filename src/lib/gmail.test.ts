import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRawRfc2822Message,
  decodeBase64Url,
  encodeBase64Url,
  encodeMimeHeader,
  extractEmailAddress,
  extractHtmlBody,
  extractPlainTextBody,
  getHeader,
  htmlToPlainText,
  isValidEmailAddress,
  GmailApiError,
} from './gmail.ts';

test('encodeBase64Url and decodeBase64Url round-trip Portuguese UTF-8 text', () => {
  const sample = 'Comissão aprovada: R$ 1.250,00 — Parabéns, João!';
  const encoded = encodeBase64Url(sample);
  assert.ok(!encoded.includes('+'));
  assert.ok(!encoded.includes('/'));
  assert.ok(!encoded.includes('='));
  assert.equal(decodeBase64Url(encoded), sample);
});

test('encodeMimeHeader keeps ASCII plain and encodes non-ASCII UTF-8 safely without CRLF injection', () => {
  assert.equal(encodeMimeHeader('Weekly Report\r\nBcc: evil@example.com'), 'Weekly Report Bcc: evil@example.com');
  const encoded = encodeMimeHeader('Relatório de Comissões — Março');
  assert.ok(encoded.startsWith('=?UTF-8?B?'));
  assert.ok(encoded.endsWith('?='));
  assert.ok(!encoded.includes('\r') && !encoded.includes('\n'));
});

test('isValidEmailAddress validates addresses and rejects CRLF injection', () => {
  assert.equal(isValidEmailAddress('vendas@empresa.com.br'), true);
  assert.equal(isValidEmailAddress('invalido'), false);
  assert.equal(isValidEmailAddress('user@empresa.com\r\nBcc: x@y.com'), false);
  assert.equal(extractEmailAddress('Maria Silva <maria@empresa.com.br>'), 'maria@empresa.com.br');
});

test('buildRawRfc2822Message builds valid base64url MIME message and rejects bad recipients', () => {
  const raw = buildRawRfc2822Message({
    to: 'cliente@empresa.com.br',
    cc: 'gestor@empresa.com.br',
    subject: 'Proposta Comercial — SalesPro',
    body: 'Olá! Segue atualização de metas e comissões.',
    from: 'equipe@empresa.com.br',
  });
  const decoded = decodeBase64Url(raw);
  assert.match(decoded, /To: cliente@empresa\.com\.br/);
  assert.match(decoded, /Cc: gestor@empresa\.com\.br/);
  assert.match(decoded, /Subject: =\?UTF-8\?B\?/);
  assert.match(decoded, /Content-Type: text\/plain; charset="UTF-8"/);

  assert.throws(
    () =>
      buildRawRfc2822Message({
        to: 'nao-e-email',
        subject: 'Teste',
        body: 'Corpo',
      }),
    (err: unknown) => err instanceof GmailApiError && err.status === 400,
  );
});

test('getHeader performs case-insensitive header lookup', () => {
  const headers = [
    { name: 'From', value: 'Ana <ana@empresa.com>' },
    { name: 'Message-ID', value: '<abc@mail.gmail.com>' },
  ];
  assert.equal(getHeader(headers, 'from'), 'Ana <ana@empresa.com>');
  assert.equal(getHeader(headers, 'message-id'), '<abc@mail.gmail.com>');
  assert.equal(getHeader(headers, 'subject'), '');
});

test('extractPlainTextBody prefers text/plain and safely falls back to text/html', () => {
  const multipart = {
    mimeType: 'multipart/alternative',
    parts: [
      { mimeType: 'text/plain', body: { data: encodeBase64Url('Texto simples em português') } },
      { mimeType: 'text/html', body: { data: encodeBase64Url('<p>HTML</p>') } },
    ],
  };
  assert.equal(extractPlainTextBody(multipart), 'Texto simples em português');
  assert.equal(extractHtmlBody(multipart), '<p>HTML</p>');

  const htmlOnly = {
    mimeType: 'text/html',
    body: { data: encodeBase64Url('<script>alert(1)</script><p>Olá &amp; bem-vindo!</p>') },
  };
  assert.equal(extractPlainTextBody(htmlOnly), 'Olá & bem-vindo!');
  assert.equal(htmlToPlainText('<style>body{}</style><div>Linha 1</div><div>Linha 2</div>'), 'Linha 1\nLinha 2');
});
