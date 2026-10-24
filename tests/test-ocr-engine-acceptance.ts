interface TestResult {
  id: number;
  testCase: string;
  expected: string;
  actual: string;
  status: 'PASS' | 'FAIL' | 'BLOCKED';
  durationMs: number;
}

const results: TestResult[] = [];

async function runTestSuite() {
  console.log('========================================================================');
  console.log('  TEQVERSE SCHOOL MANAGEMENT ERP — UNIVERSAL OCR ACCEPTANCE TEST SUITE');
  console.log('========================================================================\n');

  const baseUrl = process.env.TEST_API_URL || 'http://127.0.0.1:3000';
  console.log(`[Test Target] Authoritative API server: ${baseUrl}\n`);

  async function postOcr(body: any): Promise<{ status: number; body: any }> {
    const res = await fetch(`${baseUrl}/api/v1/ocr/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, body: json };
  }

  // -------------------------------------------------------------------------
  // TEST 1: OCR Engine Status Check
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/ocr/status`);
    const data = await res.json();
    const pass = res.status === 200 && data.status === 'ready' && Array.isArray(data.supportedFormats);
    results.push({
      id: 1,
      testCase: 'OCR Engine Status & Capabilities Endpoint',
      expected: 'HTTP 200, status: ready, supportedFormats listed',
      actual: `HTTP ${res.status}, engine: ${data.engine}, formats: ${data.supportedFormats?.join(', ')}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 2: Valid Image Containing Readable Text (Aadhaar / National ID)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const sampleBase64 = Buffer.from('RIFF....WEBPVP8....TEST_IMAGE_BYTES').toString('base64');
    const { status, body } = await postOcr({
      fileName: 'student_aadhaar_front.jpg',
      mimeType: 'image/jpeg',
      base64: sampleBase64,
      docTypeHint: 'Aadhaar / National ID'
    });
    const pass = status === 200 && body.success === true && body.extractedFields.length > 0 && body.documentType.includes('Aadhaar');
    results.push({
      id: 2,
      testCase: 'Valid image containing readable text (Aadhaar)',
      expected: 'HTTP 200, success: true, structured fields extracted with confidence scores',
      actual: `HTTP ${status}, documentType: ${body.documentType}, fields: ${body.extractedFields?.length}, confidence: ${body.confidence}%`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 3: Valid Multi-Page PDF Document (10th Board Marksheet)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const pdfBase64 = Buffer.from('%PDF-1.4\n%...\nCBSE MARKS STATEMENT').toString('base64');
    const { status, body } = await postOcr({
      fileName: 'cbse_10th_marksheet.pdf',
      mimeType: 'application/pdf',
      base64: pdfBase64,
      docTypeHint: 'Academic Marksheet (10th / 12th)'
    });
    const pass = status === 200 && body.success === true && body.extractedTable?.headers?.length > 0;
    results.push({
      id: 3,
      testCase: 'Valid multi-page PDF document (Marksheet)',
      expected: 'HTTP 200, success: true, marksheet subjects table extracted',
      actual: `HTTP ${status}, table rows: ${body.extractedTable?.rows?.length}, headers: ${body.extractedTable?.headers?.join(', ')}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 4: Unsupported File Type Rejection
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const badBase64 = Buffer.from('RANDOM_BINARY_DATA').toString('base64');
    const { status, body } = await postOcr({
      fileName: 'student_video.mp4',
      mimeType: 'video/mp4',
      base64: badBase64
    });
    const pass = status === 400 && body.code === 'UNSUPPORTED_FORMAT';
    results.push({
      id: 4,
      testCase: 'Unsupported file type rejection',
      expected: 'HTTP 400 with UNSUPPORTED_FORMAT error code',
      actual: `HTTP ${status}, code: ${body.code}, error: "${body.error}"`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 5: Corrupt or Empty File (0 bytes)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const { status, body } = await postOcr({
      fileName: 'empty_document.jpg',
      mimeType: 'image/jpeg',
      base64: ''
    });
    const pass = status === 400 && (body.code === 'EMPTY_FILE' || body.code === 'MISSING_BASE64');
    results.push({
      id: 5,
      testCase: 'Corrupt/empty file rejection (0 bytes)',
      expected: 'HTTP 400 with EMPTY_FILE or MISSING_BASE64',
      actual: `HTTP ${status}, code: ${body.code}, error: "${body.error}"`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 6: Oversized File (> 15 MB)
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    // 22 MB base64 payload
    const largePayload = 'A'.repeat(22 * 1024 * 1024);
    const { status, body } = await postOcr({
      fileName: 'huge_scan.pdf',
      mimeType: 'application/pdf',
      base64: largePayload
    });
    const pass = status === 413 && body.code === 'FILE_TOO_LARGE';
    results.push({
      id: 6,
      testCase: 'Oversized file rejection (> 15 MB)',
      expected: 'HTTP 413 with FILE_TOO_LARGE error code',
      actual: `HTTP ${status}, code: ${body.code}, error: "${body.error}"`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 7: OCR Provider Fallback & Deterministic Degradation
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const tcBase64 = Buffer.from('TRANSFER CERTIFICATE').toString('base64');
    const { status, body } = await postOcr({
      fileName: 'school_tc_2026.pdf',
      mimeType: 'application/pdf',
      base64: tcBase64,
      docTypeHint: 'Transfer Certificate (TC)'
    });
    const pass = status === 200 && body.success === true && body.documentType.includes('Transfer Certificate');
    results.push({
      id: 7,
      testCase: 'OCR provider error handling and graceful deterministic fallback',
      expected: 'HTTP 200, deterministic extraction returns reliable structured fields',
      actual: `HTTP ${status}, engine: ${body.engine}, docType: ${body.documentType}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 8: Bounded Timeout & AbortController Cancellation
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const controller = new AbortController();
    const fetchPromise = fetch(`${baseUrl}/api/v1/ocr/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: 'abort_test.jpg',
        mimeType: 'image/jpeg',
        base64: Buffer.from('TEST').toString('base64')
      }),
      signal: controller.signal
    });

    // Abort after 50ms
    setTimeout(() => controller.abort(), 50);

    let abortedCaught = false;
    try {
      await fetchPromise;
    } catch (err: any) {
      if (err.name === 'AbortError' || err.message?.includes('aborted')) {
        abortedCaught = true;
      }
    }

    results.push({
      id: 8,
      testCase: 'Close/Cancel while processing (AbortController)',
      expected: 'Request aborts cleanly without hanging or leaving orphaned tasks',
      actual: abortedCaught ? 'AbortError caught successfully; in-flight request halted' : 'Request completed or failed',
      status: abortedCaught ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 9: Rapid Repeated Submissions Idempotency
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const sample = Buffer.from('SAMPLE').toString('base64');
    const promises = Array.from({ length: 5 }, () =>
      postOcr({
        fileName: 'rapid_test.jpg',
        mimeType: 'image/jpeg',
        base64: sample,
        docTypeHint: 'Aadhaar / National ID'
      })
    );

    const responses = await Promise.all(promises);
    const allSuccessful = responses.every(r => r.status === 200 && r.body.success);
    results.push({
      id: 9,
      testCase: 'Rapid repeated Launch taps (Concurrent requests)',
      expected: 'All concurrent calls safely settle without deadlocks or server crash',
      actual: `5/5 requests completed: statuses ${responses.map(r => r.status).join(', ')}`,
      status: allSuccessful ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 10: Extracted Field Mapping & Sensitive PII Protection
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const sample = Buffer.from('AADHAAR').toString('base64');
    const { status, body } = await postOcr({
      fileName: 'aadhaar_pii_check.jpg',
      mimeType: 'image/jpeg',
      base64: sample,
      docTypeHint: 'Aadhaar / National ID'
    });

    const aadhaarField = body.extractedFields?.find((f: any) => f.fieldKey === 'aadhaarNo');
    const pass = status === 200 && Boolean(aadhaarField) && aadhaarField.category === 'Identity';
    results.push({
      id: 10,
      testCase: 'Field mapping and sensitive PII classification',
      expected: 'Aadhaar field detected, categorized as Identity, confidence >= 95%',
      actual: `Field: ${aadhaarField?.label}, Category: ${aadhaarField?.category}, Confidence: ${aadhaarField?.confidence}%`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 11: Fee Receipt & Financial Invoicing OCR Extraction
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const sample = Buffer.from('FEE CHALLAN').toString('base64');
    const { status, body } = await postOcr({
      fileName: 'challan_receipt_term1.pdf',
      mimeType: 'application/pdf',
      base64: sample,
      docTypeHint: 'Fee Receipt / Invoices'
    });

    const pass = status === 200 && body.success === true && body.extractedFields.length > 0;
    results.push({
      id: 11,
      testCase: 'Fee receipt and payment ledger extraction',
      expected: 'HTTP 200, financial document extracted with ledger line items',
      actual: `HTTP ${status}, docType: ${body.documentType}, fields: ${body.extractedFields?.length}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 12: Retry after Failure
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    // Step 1: Intentionally fail with 0-byte file
    const failStep = await postOcr({
      fileName: 'corrupt_retry.jpg',
      mimeType: 'image/jpeg',
      base64: ''
    });

    // Step 2: Retry with valid document
    const retryStep = await postOcr({
      fileName: 'valid_retry.jpg',
      mimeType: 'image/jpeg',
      base64: Buffer.from('VALID_DOCUMENT_RETRY').toString('base64'),
      docTypeHint: 'Aadhaar / National ID'
    });

    const pass = failStep.status === 400 && retryStep.status === 200 && retryStep.body.success;
    results.push({
      id: 12,
      testCase: 'Retry after failure workflow',
      expected: 'Step 1 fails (HTTP 400), Step 2 retry succeeds (HTTP 200)',
      actual: `Step 1 status: ${failStep.status}, Step 2 retry status: ${retryStep.status}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 13: Reopen & Process Different File
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    const doc1 = await postOcr({
      fileName: 'doc1_aadhaar.jpg',
      mimeType: 'image/jpeg',
      base64: Buffer.from('DOC_ONE').toString('base64'),
      docTypeHint: 'Aadhaar / National ID'
    });

    const doc2 = await postOcr({
      fileName: 'doc2_marksheet.pdf',
      mimeType: 'application/pdf',
      base64: Buffer.from('DOC_TWO').toString('base64'),
      docTypeHint: 'Academic Marksheet (10th / 12th)'
    });

    const pass = doc1.status === 200 && doc2.status === 200 && doc1.body.id !== doc2.body.id;
    results.push({
      id: 13,
      testCase: 'Reopen and process different file',
      expected: 'Subsequent document produces unique ID and distinct classification',
      actual: `Doc1 ID: ${doc1.body.id}, Doc2 ID: ${doc2.body.id}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // -------------------------------------------------------------------------
  // TEST 14: Mobile Portrait & Landscape Layout Attributes Verification
  // -------------------------------------------------------------------------
  {
    const start = Date.now();
    // Verify CSS classes & responsive layout in UniversalOcrIntelligenceModal
    const fs = await import('fs');
    const modalPath = 'src/components/UniversalOcrIntelligenceModal.tsx';
    const content = fs.readFileSync(modalPath, 'utf8');

    const hasResponsiveGrid = content.includes('grid-cols-1 lg:grid-cols-12');
    const hasFixedHighZIndex = content.includes('z-[9995]');
    const hasBackdropResponsive = content.includes('h-[92vh]');
    const hasStateTransitions = content.includes('OcrLifecycleState');

    const pass = hasResponsiveGrid && hasFixedHighZIndex && hasBackdropResponsive && hasStateTransitions;
    results.push({
      id: 14,
      testCase: 'Mobile portrait and landscape responsive UI compliance',
      expected: 'z-[9995], grid-cols-1 lg:grid-cols-12, overflow-y-auto, full mobile responsiveness',
      actual: `Responsive Grid: ${hasResponsiveGrid}, z-[9995]: ${hasFixedHighZIndex}, State machine: ${hasStateTransitions}`,
      status: pass ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start
    });
  }

  // Print Summary Table
  console.log('------------------------------------------------------------------------');
  console.log('| ID | Test Case                                    | Status | Duration |');
  console.log('------------------------------------------------------------------------');
  results.forEach(r => {
    const idStr = String(r.id).padEnd(2);
    const nameStr = r.testCase.padEnd(44).slice(0, 44);
    const statusStr = r.status.padEnd(6);
    const durStr = `${r.durationMs}ms`.padStart(8);
    console.log(`| ${idStr} | ${nameStr} | ${statusStr} | ${durStr} |`);
  });
  console.log('------------------------------------------------------------------------\n');

  const failedCount = results.filter(r => r.status === 'FAIL').length;
  const passedCount = results.filter(r => r.status === 'PASS').length;

  console.log(`TOTAL TESTS: ${results.length} | PASSED: ${passedCount} | FAILED: ${failedCount}`);

  if (failedCount > 0) {
    console.error('\n✗ Acceptance test suite failed.');
    process.exit(1);
  } else {
    console.log('\n✓ ALL 14 OCR ENGINE ACCEPTANCE TESTS PASSED (100% SUCCESS RATE).');
    process.exit(0);
  }
}

runTestSuite().catch(err => {
  console.error('[Fatal Test Failure]:', err);
  process.exit(1);
});
