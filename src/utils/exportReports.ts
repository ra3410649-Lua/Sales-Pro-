import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { Company } from '../types/salespro';
import {
  buildCompanyDocumentFooterLines,
  buildCompanyDocumentHeaderLines,
  getCompanyDisplayName,
  hexToRgbTuple,
  resolveCompanyBrandColors,
} from './companyBrand';
import { convertImageDataUrlToPdfPng } from '../hooks/useCompanyBrand';
import { formatBRL, formatDateTimeBR, formatPercent } from './salesEngine';

export interface ReportExportPayload {
  title: string;
  subtitle: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  filenameBase: string;
  company?: Company | null;
  logoDataUrl?: string | null;
}

export async function exportReportToPDF(payload: ReportExportPayload): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const colors = resolveCompanyBrandColors(payload.company);
  const primaryRgb = hexToRgbTuple(colors.primary);
  const secondaryRgb = hexToRgbTuple(colors.secondary);

  // Header band using company's primary brand color
  doc.setFillColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  doc.rect(0, 0, pageWidth, 82, 'F');

  let textX = 36;
  const pdfLogo = payload.logoDataUrl ? await convertImageDataUrlToPdfPng(payload.logoDataUrl) : null;

  if (pdfLogo) {
    try {
      const imgFormat = pdfLogo.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(36, 15, 52, 52, 6, 6, 'F');
      doc.addImage(pdfLogo, imgFormat, 40, 19, 44, 44, undefined, 'FAST');
      textX = 102;
    } catch {
      textX = 36;
    }
  } else {
    // Reserved placeholder box (never a generic fake logo)
    doc.setDrawColor(148, 163, 184);
    doc.setLineDashPattern([3, 2], 0);
    doc.roundedRect(36, 15, 52, 52, 6, 6, 'S');
    doc.setLineDashPattern([], 0);
    doc.setFontSize(7);
    doc.setTextColor(203, 213, 225);
    doc.text('Sem logo', 62, 43, { align: 'center' });
    textX = 102;
  }

  const companyName = payload.company ? getCompanyDisplayName(payload.company) : 'SalesPro';
  const headerLines = payload.company ? buildCompanyDocumentHeaderLines(payload.company) : [];

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(`${companyName} — ${payload.title}`, textX, 34);

  doc.setFontSize(9.5);
  doc.setTextColor(226, 232, 240);
  doc.text(`${payload.subtitle} · Gerado em ${formatDateTimeBR(new Date().toISOString())}`, textX, 51);

  if (headerLines.length > 1) {
    const infoLine = headerLines.slice(1).join(' | ').slice(0, 140);
    doc.setFontSize(8);
    doc.setTextColor(203, 213, 225);
    doc.text(infoLine, textX, 66);
  }

  // Secondary accent bar
  doc.setFillColor(secondaryRgb[0], secondaryRgb[1], secondaryRgb[2]);
  doc.rect(0, 82, pageWidth, 3, 'F');

  autoTable(doc, {
    head: [payload.columns],
    body: payload.rows,
    startY: 100,
    margin: { bottom: 52 },
    styles: {
      fontSize: 9,
      cellPadding: 6,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: primaryRgb,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  // Footer with company contact/social/custom text on every page
  const footerLines = payload.company ? buildCompanyDocumentFooterLines(payload.company) : [];
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(36, pageHeight - 40, pageWidth - 36, pageHeight - 40);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    const footerText = footerLines.join(' · ').slice(0, 160) || `${companyName} — Relatório Comercial`;
    doc.text(footerText, 36, pageHeight - 24);
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - 36, pageHeight - 24, { align: 'right' });
  }

  doc.save(`${payload.filenameBase}.pdf`);
}

export function exportReportToExcel(payload: ReportExportPayload): void {
  const headerLines = payload.company ? buildCompanyDocumentHeaderLines(payload.company) : ['SalesPro'];
  const footerLines = payload.company ? buildCompanyDocumentFooterLines(payload.company) : [];

  const worksheetData: Array<Array<string | number>> = [
    [`${headerLines[0]} — ${payload.title}`],
    ...headerLines.slice(1).map((line) => [line]),
    [`${payload.subtitle} · Gerado em ${formatDateTimeBR(new Date().toISOString())}`],
    [],
    payload.columns,
    ...payload.rows,
  ];

  if (footerLines.length > 0) {
    worksheetData.push([]);
    footerLines.forEach((line) => worksheetData.push([line]));
  }

  const worksheet = XLSX.utils.aoa_to_sheet(worksheetData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Relatório');
  XLSX.writeFile(workbook, `${payload.filenameBase}.xlsx`);
}

export function exportBackupJSON(data: unknown, filename = 'salespro_backup'): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export { formatBRL, formatPercent };
