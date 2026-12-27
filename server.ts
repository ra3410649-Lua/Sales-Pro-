import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  handleCreateMpCharge,
  handleGetFiscalProviderStatus,
  handleGetMpChargeStatus,
  handleGetMpOAuthUrl,
  handleGetMpPlatformStatus,
  handleGetMpStatus,
  handleListMpTransactions,
  handleMpDisconnect,
  handleMpOAuthCallback,
  handleMpWebhook,
  handleRefundMpCharge,
  handleTestMpConnection,
  isFiscalProviderConfigured,
  isMpAppConfigured,
} from './server/mercadoPago.ts';
import { getEnvReadiness } from './server/envConfig.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ALLOWED_OCR_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/pdf',
]);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function sanitizeJsonString(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cookieParser());
  app.use(express.json({ limit: '12mb' }));

  // Basic health check endpoint (non-secret readiness flags only)
  app.get('/api/health', (_req, res) => {
    const readiness = getEnvReadiness();
    res.json({
      ok: true,
      ocrConfigured: readiness.geminiOcrConfigured,
      mpOauthConfigured: isMpAppConfigured(),
      fiscalProviderConfigured: isFiscalProviderConfigured(),
      readiness,
    });
  });

  // Official Mercado Pago multi-tenant platform, OAuth, test, transactions, charges, status, refunds & webhooks
  app.get('/api/mp/platform', handleGetMpPlatformStatus);
  app.get('/api/mp/oauth/url', handleGetMpOAuthUrl);
  app.get('/auth/callback', handleMpOAuthCallback);
  app.get('/auth/callback/', handleMpOAuthCallback);
  app.get('/api/mp/status', handleGetMpStatus);
  app.post('/api/mp/test', handleTestMpConnection);
  app.post('/api/mp/disconnect', handleMpDisconnect);
  app.get('/api/mp/transactions', handleListMpTransactions);
  app.post('/api/mp/charges', handleCreateMpCharge);
  app.get('/api/mp/charges/:paymentId', handleGetMpChargeStatus);
  app.post('/api/mp/refund', handleRefundMpCharge);
  app.post('/api/mp/webhooks', handleMpWebhook);

  // Fiscal provider honesty status (NF-e / NFC-e / NFS-e)
  app.get('/api/fiscal/status', handleGetFiscalProviderStatus);

  // Server-side OCR & Smart Expense Extraction via Gemini Interactions API
  app.post('/api/ocr/extract-expense', async (req, res) => {
    try {
      const { base64Data, mimeType, fileName } = req.body ?? {};
      if (typeof base64Data !== 'string' || !base64Data.trim()) {
        res.status(400).json({ error: 'Arquivo não enviado ou vazio.' });
        return;
      }

      const normalizedMime = typeof mimeType === 'string' ? mimeType.toLowerCase().trim() : '';
      if (!ALLOWED_OCR_MIMES.has(normalizedMime)) {
        res.status(400).json({
          error: 'Formato não suportado para leitura OCR. Envie PNG, JPG, WEBP ou PDF.',
        });
        return;
      }

      const cleanBase64 = base64Data.includes(',')
        ? base64Data.slice(base64Data.indexOf(',') + 1)
        : base64Data;

      if (cleanBase64.length > 10_000_000) {
        res.status(413).json({
          error: 'Arquivo excede o limite de 7 MB para leitura OCR.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'A chave do serviço OCR (GEMINI_API_KEY) não está configurada no servidor. Configure em Settings > Secrets ou preencha a despesa manualmente.',
        });
        return;
      }

      const contentType = normalizedMime === 'application/pdf' ? 'document' : 'image';
      const today = new Date().toISOString().slice(0, 10);

      const prompt = [
        `Analise este documento fiscal/recibo/comprovante brasileiro (${typeof fileName === 'string' ? fileName : 'anexo'}).`,
        'Extraia com máxima precisão apenas os dados visíveis no documento.',
        'Não invente valores. Se um campo não estiver legível ou presente, retorne string vazia "" ou 0.',
        `Se não houver data de vencimento explícita, use a data de emissão ou "${today}".`,
        'Para paymentMethod, escolha exatamente um: "pix", "cash", "debit_card", "credit_card", "boleto", "transfer", "store_credit".',
        'Para expenseKind, escolha exatamente "fixed" (aluguel, energia, internet, software mensal, folha, impostos fixos) ou "variable" (compras avulsas, transporte, alimentação, manutenção).',
      ].join(' ');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          {
            type: contentType,
            mime_type: normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        system_instruction:
          'Você é um especialista contábil brasileiro em OCR de notas fiscais (NF-e, NFC-e, NFS-e), boletos e comprovantes. Retorne exclusivamente JSON válido em português conforme o schema.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              supplierName: { type: 'string' },
              supplierTaxId: { type: 'string' },
              issueDate: { type: 'string' },
              documentNumber: { type: 'string' },
              totalAmount: { type: 'number' },
              dueDate: { type: 'string' },
              suggestedCategory: { type: 'string' },
              paymentMethod: { type: 'string' },
              expenseKind: { type: 'string' },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    description: { type: 'string' },
                    quantity: { type: 'number' },
                    unitPrice: { type: 'number' },
                    totalPrice: { type: 'number' },
                  },
                  required: ['description', 'quantity', 'unitPrice', 'totalPrice'],
                },
              },
              rawTextSummary: { type: 'string' },
              confidenceNote: { type: 'string' },
            },
            required: [
              'supplierName',
              'supplierTaxId',
              'issueDate',
              'documentNumber',
              'totalAmount',
              'dueDate',
              'suggestedCategory',
              'paymentMethod',
              'expenseKind',
              'items',
            ],
          },
        },
      });

      const rawOutput = interaction.output_text ?? '';
      if (!rawOutput.trim()) {
        res.status(502).json({
          error: 'O serviço OCR não retornou conteúdo legível para este documento.',
        });
        return;
      }

      const parsed = JSON.parse(sanitizeJsonString(rawOutput));
      res.json({ ok: true, data: parsed });
    } catch (error) {
      console.error('Erro OCR /api/ocr/extract-expense:', error);
      const message = error instanceof Error ? error.message : 'Erro interno ao processar documento OCR.';
      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
        res.status(403).json({
          error: 'Verifique a chave do serviço OCR em Settings > Secrets para habilitar a leitura automática.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'Limite de leitura OCR temporariamente atingido. Tente novamente em instantes ou lance manualmente.',
        });
        return;
      }
      res.status(500).json({ error: `Falha na leitura OCR: ${message}` });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    const readiness = getEnvReadiness();
    console.log(`SalesPro ERP server running at http://localhost:${PORT} (${readiness.runtimeMode})`);
    if (readiness.missingOptionalVars.length > 0) {
      console.log(
        `[SalesPro] Modo livre: integrações externas opcionais pendentes (${readiness.missingOptionalVars.join(', ')}). O sistema funciona normalmente para desenvolvimento.`,
      );
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
