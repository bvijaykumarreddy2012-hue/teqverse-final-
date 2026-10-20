import { useState, useCallback } from 'react';
import { exportElementToPdf, PdfExportOptions } from '../utils/pdfExport';

export interface UsePdfExportResult {
  exportPdf: (
    element: HTMLElement | null,
    filename: string,
    options?: PdfExportOptions
  ) => Promise<boolean>;
  isExporting: boolean;
  error: string | null;
}

/**
 * Reusable React Hook for exporting any DOM element (Report Cards, Fee Receipts,
 * Hall Tickets, ID Cards Grid, Certificates, Vouchers) directly to crisp PDF downloads.
 * Uses jsPDF and safeHtml2Canvas with automatic oklch color conversion.
 */
export function usePdfExport(): UsePdfExportResult {
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exportPdf = useCallback(
    async (
      element: HTMLElement | null,
      filename: string,
      options?: PdfExportOptions
    ): Promise<boolean> => {
      if (!element) {
        const err = 'PDF Export failed: Target element container not found.';
        console.warn(err);
        setError(err);
        return false;
      }

      setIsExporting(true);
      setError(null);

      try {
        const success = await exportElementToPdf(element, filename, options);
        if (!success) {
          setError('Failed to generate PDF document.');
        }
        return success;
      } catch (err: any) {
        console.error('Error in usePdfExport hook:', err);
        const errMsg = err?.message || 'An unexpected error occurred during PDF generation.';
        setError(errMsg);
        return false;
      } finally {
        setIsExporting(false);
      }
    },
    []
  );

  return {
    exportPdf,
    isExporting,
    error
  };
}
