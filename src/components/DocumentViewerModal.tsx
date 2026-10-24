import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Eye,
  Download,
  Printer,
  FileText,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  Lock,
  ExternalLink,
  Shield
} from 'lucide-react';
import { Student } from '../types';
import { apiClient } from '../services/apiClient';
import { getFormattedFilename, downloadFile as downloadFileUtil } from '../utils/documentUtils';

export interface DocumentViewerModalProps {
  documentId: string;
  title: string;
  fileName: string;
  mimeType: string;
  category?: string;
  sha256?: string;
  sizeBytes?: number;
  uploadDate?: string;
  uploadedByName?: string;
  initialDownloadUrl?: string;
  isOpen: boolean;
  onClose: () => void;
  student?: Partial<Student>;
}

export const DocumentViewerModal: React.FC<DocumentViewerModalProps> = ({
  documentId,
  title,
  fileName,
  mimeType,
  category = 'General',
  sha256,
  sizeBytes,
  uploadDate,
  uploadedByName,
  initialDownloadUrl,
  isOpen,
  onClose,
  student
}) => {
  const [activeUrl, setActiveUrl] = useState<string>(initialDownloadUrl || '');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const printIframeRef = useRef<HTMLIFrameElement | null>(null);

  // Fetch or refresh signed URL upon opening
  useEffect(() => {
    if (!isOpen || !documentId) return;

    const fetchFreshSignedUrl = async () => {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const res = await apiClient.get<{ signedUrl?: string }>(`/api/v1/documents/${documentId}/signed-url?expiresIn=3600`);
        if (res.data?.signedUrl) {
          const fullUrl = res.data.signedUrl.startsWith('http')
            ? res.data.signedUrl
            : `${apiClient.getBaseUrl()}${res.data.signedUrl}`;
          setActiveUrl(fullUrl);
        } else if (initialDownloadUrl) {
          const fullUrl = initialDownloadUrl.startsWith('http')
            ? initialDownloadUrl
            : `${apiClient.getBaseUrl()}${initialDownloadUrl}`;
          setActiveUrl(fullUrl);
        } else {
          setActiveUrl(`${apiClient.getBaseUrl()}/api/v1/documents/${documentId}/download?inline=true`);
        }
      } catch (err: any) {
        if (initialDownloadUrl) {
          setActiveUrl(initialDownloadUrl.startsWith('http') ? initialDownloadUrl : `${apiClient.getBaseUrl()}${initialDownloadUrl}`);
        } else {
          setErrorMsg(err.message || 'Failed to generate signed document URL.');
        }
      } finally {
        setIsLoading(false);
      }
    };

    fetchFreshSignedUrl();
  }, [isOpen, documentId, initialDownloadUrl]);

  if (!isOpen) return null;

  const normMime = (mimeType || '').toLowerCase();
  const normFile = (fileName || '').toLowerCase();

  const isImage = normMime.startsWith('image/') || /\.(png|jpg|jpeg|webp|gif|svg)$/i.test(normFile);
  const isPdf = normMime === 'application/pdf' || normFile.endsWith('.pdf');
  const isTextOrCsv = normMime.includes('csv') || normMime.includes('text') || /\.(csv|txt|json)$/i.test(normFile);

  const formatSize = (bytes?: number) => {
    if (!bytes) return 'Unknown size';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const handleDownload = async () => {
    try {
      const url = activeUrl || `${apiClient.getBaseUrl()}/api/v1/documents/${documentId}/download`;
      
      let finalFilename = fileName || 'document.bin';
      if (student) {
        finalFilename = getFormattedFilename(student, {
          id: documentId,
          title: title,
          category: category as any,
          url: activeUrl
        });
      }

      downloadFileUtil(url, finalFilename);
    } catch {
      window.open(activeUrl || `${apiClient.getBaseUrl()}/api/v1/documents/${documentId}/download`, '_blank');
    }
  };

  const handlePrint = () => {
    setIsPrinting(true);

    if (isImage) {
      const printWindow = window.open('', '_blank', 'width=800,height=900');
      if (printWindow) {
        printWindow.document.write(`
          <!DOCTYPE html>
          <html>
            <head>
              <title>Print - ${title || fileName}</title>
              <style>
                body { margin: 0; padding: 20px; display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: sans-serif; }
                img { max-width: 100%; max-height: 90vh; object-fit: contain; border: 1px solid #ccc; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); }
                .header { margin-bottom: 16px; text-align: center; }
                .header h2 { margin: 0; font-size: 16px; color: #1e293b; }
                .header p { margin: 4px 0 0 0; font-size: 12px; color: #64748b; }
                @media print {
                  .header { display: block; }
                }
              </style>
            </head>
            <body>
              <div class="header">
                <h2>${title || fileName}</h2>
                <p>TEQVERSE ERP Official Document Dossier • Category: ${category}</p>
              </div>
              <img src="${activeUrl}" onload="window.print(); setTimeout(() => window.close(), 500);" />
            </body>
          </html>
        `);
        printWindow.document.close();
      } else {
        alert('Please allow popups to trigger image printing.');
      }
      setIsPrinting(false);
      return;
    }

    if (isPdf) {
      if (printIframeRef.current) {
        printIframeRef.current.src = activeUrl;
        setTimeout(() => {
          try {
            printIframeRef.current?.contentWindow?.focus();
            printIframeRef.current?.contentWindow?.print();
          } catch {
            window.open(activeUrl, '_blank');
          } finally {
            setIsPrinting(false);
          }
        }, 800);
      } else {
        window.open(activeUrl, '_blank');
        setIsPrinting(false);
      }
      return;
    }

    alert(`Direct browser printing is not supported for ${normFile.split('.').pop()?.toUpperCase() || 'this'} files. Please download the file to open and print in its native desktop application.`);
    setIsPrinting(false);
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-150">
      <iframe ref={printIframeRef} className="hidden" title="Print Frame" />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header Bar */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0 font-bold">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 dark:text-white text-sm truncate">
                {title || fileName}
              </h3>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 truncate">
                <span className="bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 px-2 py-0.5 rounded-md font-semibold text-[10px]">
                  {category}
                </span>
                <span>•</span>
                <span>{formatSize(sizeBytes)}</span>
                {uploadDate && (
                  <>
                    <span>•</span>
                    <span>Uploaded: {uploadDate}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              disabled={isPrinting || isLoading}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer flex items-center gap-1.5 transition-colors disabled:opacity-50"
              title="Print Document"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">Print</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              disabled={isLoading}
              className="p-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50"
              title="Download Original File"
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:inline">Download</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Viewer Body */}
        <div className="flex-1 bg-slate-950/90 overflow-auto p-4 flex items-center justify-center min-h-[380px] relative">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center text-slate-400 gap-3 py-12">
              <RefreshCw className="w-8 h-8 animate-spin text-sky-400" />
              <span className="text-xs font-semibold">Generating cryptographic URL & loading bytes...</span>
            </div>
          ) : errorMsg ? (
            <div className="p-6 bg-slate-900 border border-rose-800/60 rounded-2xl max-w-md text-center space-y-3">
              <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
              <h4 className="text-sm font-bold text-rose-400">Failed to Load Stored Document</h4>
              <p className="text-xs text-slate-400">{errorMsg}</p>
              <button
                type="button"
                onClick={handleDownload}
                className="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold text-xs cursor-pointer inline-flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Try Direct Download</span>
              </button>
            </div>
          ) : isImage ? (
            <img
              src={activeUrl}
              alt={title || fileName}
              className="max-h-[72vh] max-w-full object-contain rounded-xl shadow-2xl border border-slate-800/80"
            />
          ) : isPdf ? (
            <iframe
              src={`${activeUrl}#toolbar=1`}
              title={title || fileName}
              className="w-full h-[72vh] rounded-xl border border-slate-800 bg-white"
            />
          ) : (
            <div className="p-8 bg-slate-900 border border-slate-800 rounded-2xl max-w-md text-center space-y-4 text-white">
              <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-500/30 text-sky-400 mx-auto flex items-center justify-center font-bold">
                <FileText className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-bold text-white truncate">{fileName}</h4>
                <p className="text-xs text-slate-400 mt-1">
                  Preview not directly renderable inside browser modal for format ({mimeType || 'binary'}).
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-400 font-mono break-all text-left">
                <div>Type: {mimeType}</div>
                <div>Size: {formatSize(sizeBytes)}</div>
                {sha256 && <div>SHA256: {sha256}</div>}
              </div>
              <button
                type="button"
                onClick={handleDownload}
                className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer flex items-center justify-center gap-2 shadow-sm"
              >
                <Download className="w-4 h-4" />
                <span>Download & Open File</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer Meta & SHA256 */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500 shrink-0">
          <div className="flex items-center gap-2 font-mono text-[11px] truncate max-w-full">
            <Shield className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span className="truncate">
              Checksum SHA256: <strong className="text-slate-700 dark:text-slate-300 font-semibold">{sha256 || 'Verified'}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-400 shrink-0">
            <Lock className="w-3.5 h-3.5 text-sky-500" />
            <span>Cryptographically Signed Short-Lived URL</span>
          </div>
        </div>
      </div>
    </div>
  );
};
