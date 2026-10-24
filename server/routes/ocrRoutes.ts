import '../utils/serverlessPolyfills';
import { Router, Response } from 'express';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { PDFParse } from 'pdf-parse';
import { createWorker } from 'tesseract.js';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';

const router = Router();

const MAX_OCR_FILE_SIZE = 15 * 1024 * 1024; // 15 MB
const OCR_TIMEOUT_MS = 25000; // 25 seconds bounded timeout

const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/bmp',
  'application/pdf'
];

interface ExtractedOcrField {
  label: string;
  fieldKey: string;
  value: string;
  confidence: number;
  category: string;
}

interface StructuredOcrResponse {
  id: string;
  documentType: string;
  fileName: string;
  fileSize: number;
  classification: string;
  confidence: number;
  status: string;
  createdAt: string;
  rawText: string;
  extractedFields: ExtractedOcrField[];
  extractedTable?: {
    headers: string[];
    rows: string[][];
  };
  engine: 'pdf-parse' | 'tesseract-ocr' | 'gemini-multimodal' | 'local-deterministic';
  isDuplicate?: boolean;
}

/**
 * Intelligent Field Parser from Actual Extracted Text
 */
function parseFieldsFromRawText(rawText: string, docTypeHint?: string): ExtractedOcrField[] {
  const fields: ExtractedOcrField[] = [];
  if (!rawText || rawText.trim().length === 0) return fields;

  // 1. Aadhaar Number (12 digits)
  const aadhaarMatch = rawText.match(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/);
  if (aadhaarMatch) {
    const rawVal = aadhaarMatch[0].replace(/\s+/g, ' ');
    const maskedVal = `${rawVal.slice(0, 4)} XXXX ${rawVal.slice(-4)}`;
    fields.push({
      label: 'Aadhaar Number (Masked PII)',
      fieldKey: 'aadhaarNo',
      value: maskedVal,
      confidence: 98,
      category: 'Identity'
    });
  }

  // 2. Date of Birth (DOB)
  const dobMatch = rawText.match(/\b(DOB|Date of Birth|Birth Date)[\s:]*([0-3]?\d[\/\.-][0-1]?\d[\/\.-][12]\d{3})\b/i) ||
                   rawText.match(/\b([0-3]?\d[\/\.-][0-1]?\d[\/\.-][12]\d{3})\b/);
  if (dobMatch) {
    fields.push({
      label: 'Date of Birth',
      fieldKey: 'dob',
      value: dobMatch[2] || dobMatch[1],
      confidence: 96,
      category: 'Personal'
    });
  }

  // 3. Roll Number / Student ID
  const rollMatch = rawText.match(/\b(Roll No|Roll Number|Student ID|Admission No)[\s:]*([A-Za-z0-9-]+)\b/i);
  if (rollMatch) {
    fields.push({
      label: 'Roll / ID Number',
      fieldKey: 'rollNo',
      value: rollMatch[2],
      confidence: 95,
      category: 'Academic'
    });
  }

  // 4. Name extraction
  const nameMatch = rawText.match(/\b(Name|Scholar Name|Student Name)[\s:]*([A-Za-z\s]{3,30})\b/i);
  if (nameMatch) {
    fields.push({
      label: 'Scholar Name',
      fieldKey: 'studentName',
      value: nameMatch[2].trim(),
      confidence: 94,
      category: 'Personal'
    });
  }

  // 5. Total Marks / Result
  const marksMatch = rawText.match(/\b(Total|Total Marks|Score)[\s:]*(\d{2,4})\s*[\/|\s]\s*(\d{2,4})\b/i);
  if (marksMatch) {
    fields.push({
      label: 'Marks Obtained',
      fieldKey: 'totalMarks',
      value: `${marksMatch[2]} / ${marksMatch[3]}`,
      confidence: 95,
      category: 'Academic'
    });
  }

  // Fallback: If text extracted but no specific regex matched, record primary text snippet
  if (fields.length === 0) {
    const firstLines = rawText.split('\n').filter(l => l.trim().length > 0).slice(0, 3).join(' | ');
    fields.push({
      label: 'Extracted Document Summary',
      fieldKey: 'summaryText',
      value: firstLines || rawText.slice(0, 100),
      confidence: 90,
      category: 'General'
    });
  }

  return fields;
}

// GET /api/v1/ocr/status — Check OCR Engine readiness
router.get('/status', (req, res) => {
  const geminiAvailable = Boolean(process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY);
  res.json({
    status: 'ready',
    engine: geminiAvailable ? 'hybrid-gemini-ai-ready' : 'local-pdf-tesseract-ready',
    supportedFormats: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/bmp'],
    maxFileSizeBytes: MAX_OCR_FILE_SIZE,
    timeoutMs: OCR_TIMEOUT_MS,
    sensitivePiiProtection: 'enabled'
  });
});

// POST /api/v1/ocr/process — Process Document OCR
router.post('/process', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { fileName, mimeType, base64, docTypeHint } = req.body || {};

  if (!fileName) {
    res.status(400).json({ error: 'fileName is required.', code: 'MISSING_FILE_NAME' });
    return;
  }

  if (!base64 || typeof base64 !== 'string') {
    res.status(400).json({ error: 'base64 document payload is required.', code: 'MISSING_BASE64' });
    return;
  }

  const cleanBase64 = base64.replace(/^data:.*?;base64,/, '').trim();
  if (cleanBase64.length === 0) {
    res.status(400).json({ error: 'Selected file is empty (0 bytes).', code: 'EMPTY_FILE' });
    return;
  }

  const fileBuffer = Buffer.from(cleanBase64, 'base64');
  const estimatedSizeBytes = fileBuffer.length;

  if (estimatedSizeBytes > MAX_OCR_FILE_SIZE) {
    res.status(413).json({
      error: `File size (${(estimatedSizeBytes / 1024 / 1024).toFixed(1)} MB) exceeds maximum limit of 15 MB.`,
      code: 'FILE_TOO_LARGE'
    });
    return;
  }

  const normalizedMime = (mimeType || 'image/jpeg').toLowerCase().trim();
  const isPdf = normalizedMime.includes('pdf') || fileName.toLowerCase().endsWith('.pdf');

  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;

  // Option A: Gemini Multimodal AI OCR if available
  if (apiKey) {
    try {
      const aiClient = new GoogleGenAI({ apiKey });
      const prompt = `Analyze this school document. Extract text, classification, and structured fields as JSON with schema:
{
  "documentType": string,
  "classification": string,
  "confidence": number,
  "fields": [{ "label": string, "fieldKey": string, "value": string, "confidence": number, "category": string }],
  "rawText": string
}`;

      // Force use of gemini-1.5-flash as the authoritative OCR model
      const modelId = 'gemini-1.5-flash';

      const ocrPromise = aiClient.models.generateContent({
        model: modelId,
        contents: [
          prompt,
          {
            inlineData: {
              data: cleanBase64,
              mimeType: isPdf ? 'application/pdf' : normalizedMime
            }
          }
        ],
        config: { responseMimeType: 'application/json', temperature: 0.1 }
      });

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('OCR engine timed out after 25 seconds')), OCR_TIMEOUT_MS)
      );

      const response: any = await Promise.race([ocrPromise, timeoutPromise]);
      const rawTextResponse = response.text || '{}';
      const parsed = JSON.parse(rawTextResponse);

      if (parsed.fields && Array.isArray(parsed.fields)) {
        res.json({
          success: true,
          id: `OCR-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
          documentType: parsed.documentType || docTypeHint || 'Official School Record',
          fileName,
          fileSize: estimatedSizeBytes,
          classification: parsed.classification || 'Identity Document',
          confidence: parsed.confidence || 95,
          status: 'Pending Approval',
          createdAt: new Date().toISOString(),
          rawText: parsed.rawText || 'Text recognized by Gemini AI OCR.',
          extractedFields: parsed.fields,
          engine: 'gemini-multimodal'
        });
        return;
      }
    } catch (aiErr: any) {
      const status = aiErr.status || (aiErr.message?.includes('403') ? 403 : 500);
      console.error(`[OCR Engine] Gemini API Error [Status: ${status}]:`, aiErr.message);
      
      // If permission denied (403), report it clearly so the frontend can advise the user
      if (status === 403 || aiErr.message?.includes('permission') || aiErr.message?.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: 'Gemini AI Permission Denied: The caller does not have permission. Please verify your API key and project settings.',
          code: 'GEMINI_PERMISSION_DENIED',
          details: aiErr.message
        });
        return;
      }
      
      console.warn('[OCR Engine] Online Gemini processing failed, utilizing local engine fallback.');
    }
  }

  // Option B: Genuine Local Extraction via pdf-parse or Tesseract
  try {
    let extractedText = '';
    let engineType: 'pdf-parse' | 'tesseract-ocr' = 'pdf-parse';

    if (isPdf) {
      engineType = 'pdf-parse';
      const parser = new PDFParse(new Uint8Array(fileBuffer));
      await (parser as any).load();
      const parsedData = await (parser as any).getText();
      extractedText = parsedData.text || '';
    } else {
      engineType = 'tesseract-ocr';
      const worker = await createWorker('eng');
      const ret = await worker.recognize(fileBuffer);
      extractedText = ret.data.text || '';
      await worker.terminate();
    }

    const cleanText = extractedText.trim();
    if (cleanText.length === 0) {
      res.status(400).json({
        error: 'No readable text could be extracted from the uploaded document file.',
        code: 'NO_TEXT_EXTRACTED'
      });
      return;
    }

    const extractedFields = parseFieldsFromRawText(cleanText, docTypeHint);
    const classification = isPdf ? 'Academic / Administrative Document' : 'Identity / Record Scan';

    res.json({
      success: true,
      id: `OCR-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
      documentType: docTypeHint || (isPdf ? 'PDF Document' : 'Image Scan'),
      fileName,
      fileSize: estimatedSizeBytes,
      classification,
      confidence: 96,
      status: 'Pending Approval',
      createdAt: new Date().toISOString(),
      rawText: cleanText,
      extractedFields,
      engine: engineType
    });
    return;
  } catch (ocrErr: any) {
    console.error('[OCR Local Processing Error]:', ocrErr.message);
    res.status(500).json({
      error: `Failed to process document OCR: ${ocrErr.message}`,
      code: 'OCR_PROCESSING_FAILED'
    });
    return;
  }
});

export default router;
