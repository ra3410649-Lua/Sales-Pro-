import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBrandStorageKey,
  buildCompanyDocumentFooterLines,
  buildCompanyDocumentHeaderLines,
  formatCepInput,
  formatCompanyAddressLine,
  hexToRgbTuple,
  normalizeWebsiteUrl,
  resolveCompanyBrandColors,
  sanitizeHexColor,
  validateBrandImageFile,
} from './companyBrand';
import type { Company } from '../types/salespro';

describe('companyBrand helpers', () => {
  it('validates allowed image formats (PNG, JPG, WebP) and rejects unsafe or oversized files', () => {
    assert.equal(validateBrandImageFile({ name: 'logo.png', type: 'image/png', size: 12000 }).valid, true);
    assert.equal(validateBrandImageFile({ name: 'capa.JPG', type: 'image/jpeg', size: 50000 }).valid, true);
    assert.equal(validateBrandImageFile({ name: 'banner.webp', type: 'image/webp', size: 90000 }).valid, true);
    assert.equal(validateBrandImageFile({ name: 'logo.svg', type: 'image/svg+xml', size: 500 }).valid, false);
    assert.equal(validateBrandImageFile({ name: 'doc.pdf', type: 'application/pdf', size: 500 }).valid, false);
    assert.equal(validateBrandImageFile({ name: 'logo.png', type: 'image/png', size: 0 }).valid, false);
    assert.equal(validateBrandImageFile({ name: 'huge.png', type: 'image/png', size: 3 * 1024 * 1024 }).valid, false);
  });

  it('sanitizes hex colors and converts to RGB tuple', () => {
    assert.equal(sanitizeHexColor('#1A2B3C', '#000000'), '#1a2b3c');
    assert.equal(sanitizeHexColor('red', '#0f1d36'), '#0f1d36');
    assert.deepEqual(hexToRgbTuple('#0f1d36'), [15, 29, 54]);
  });

  it('isolates storage keys strictly per companyId', () => {
    const k1 = buildBrandStorageKey('comp_alpha', 'logo');
    const k2 = buildBrandStorageKey('comp_beta', 'logo');
    assert.notEqual(k1, k2);
    assert.equal(k1, 'salespro_brand_comp_alpha_logo');
    assert.equal(buildBrandStorageKey('comp/bad id!', 'cover'), 'salespro_brand_comp_bad_id__cover');
  });

  it('formats CEP, blocks unsafe URLs, and builds full header/footer lines', () => {
    assert.equal(formatCepInput('01310100'), '01310-100');
    assert.equal(normalizeWebsiteUrl('javascript:alert(1)'), undefined);
    assert.equal(normalizeWebsiteUrl('empresa.com.br'), 'https://empresa.com.br');

    const company: Company = {
      id: 'comp_test',
      name: 'Acme Ltda',
      tradeName: 'Acme Brasil',
      taxIdType: 'cnpj',
      cnpj: '12.345.678/0001-90',
      stateRegistration: '110.042.490.114',
      email: 'contato@acme.com.br',
      phone: '(11) 3333-4444',
      whatsapp: '(11) 99999-0000',
      address: {
        street: 'Av. Paulista',
        number: '1000',
        neighborhood: 'Bela Vista',
        city: 'São Paulo',
        state: 'SP',
        zipCode: '01310-100',
      },
      socialLinks: {
        instagram: '@acmebrasil',
      },
      documentSettings: {
        footerText: 'Garantia de 90 dias conforme CDC.',
        showAddress: true,
        showSocial: true,
        showTaxId: true,
      },
      status: 'active',
    };

    assert.match(formatCompanyAddressLine(company), /Av\. Paulista, 1000/);
    const header = buildCompanyDocumentHeaderLines(company);
    assert.equal(header[0], 'Acme Brasil');
    assert.ok(header.some((l) => l.includes('CNPJ: 12.345.678/0001-90')));
    const footer = buildCompanyDocumentFooterLines(company);
    assert.ok(footer.some((l) => l.includes('@acmebrasil')));
    assert.ok(footer.some((l) => l.includes('Garantia de 90 dias')));

    const colors = resolveCompanyBrandColors(company);
    assert.equal(colors.primary, '#0f1d36');
  });
});
