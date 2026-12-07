import type { Options as Html2CanvasOptions } from 'html2canvas';

export interface PdfExportOptions {
  orientation?: 'portrait' | 'landscape';
  format?: 'a4' | 'a5' | 'letter';
  scale?: number;
  marginMm?: number;
}

/* =========================================================================
   MATHEMATICAL OKLCH / OKLAB / COLOR TO sRGB CONVERTER (CSS Color Module 4 Spec)
   Guarantees standard rgb(...) and rgba(...) strings so html2canvas NEVER
   throws: "Attempting to parse an unsupported color function 'oklab'" or 'oklch'
   ========================================================================= */

function oklabToRgb(L: number, a: number, b: number, alphaStr?: string): string {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLinear = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLinear = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLinear = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

  const toSrgb = (c: number) => {
    const clamped = Math.max(0, Math.min(1, c));
    return clamped <= 0.0031308
      ? Math.round(clamped * 12.92 * 255)
      : Math.round((1.055 * Math.pow(clamped, 1 / 2.4) - 0.055) * 255);
  };

  const r = toSrgb(rLinear);
  const g = toSrgb(gLinear);
  const bVal = toSrgb(bLinear);

  if (alphaStr !== undefined && alphaStr !== '') {
    let alpha = parseFloat(alphaStr);
    if (alphaStr.endsWith('%')) alpha = alpha / 100;
    if (isNaN(alpha)) alpha = 1;
    return `rgba(${r}, ${g}, ${bVal}, ${Math.max(0, Math.min(1, alpha))})`;
  }
  return `rgb(${r}, ${g}, ${bVal})`;
}

export function parseAndConvertOklch(lStr: string, cStr: string, hStr: string, alphaStr?: string): string {
  let L = parseFloat(lStr);
  if (lStr.includes('%')) L = L / 100;
  if (isNaN(L)) L = 0;

  let C = parseFloat(cStr);
  if (cStr.includes('%')) C = (C / 100) * 0.4;
  if (isNaN(C)) C = 0;

  let H = parseFloat(hStr);
  if (hStr.includes('deg')) H = parseFloat(hStr);
  else if (hStr.includes('rad')) H = (parseFloat(hStr) * 180) / Math.PI;
  else if (hStr.includes('turn')) H = parseFloat(hStr) * 360;
  if (isNaN(H)) H = 0;

  const hRad = (H * Math.PI) / 180;
  const a = C * Math.cos(hRad);
  const b = C * Math.sin(hRad);

  return oklabToRgb(L, a, b, alphaStr);
}

export function parseAndConvertOklab(lStr: string, aStr: string, bStr: string, alphaStr?: string): string {
  let L = parseFloat(lStr);
  if (lStr.includes('%')) L = L / 100;
  if (isNaN(L)) L = 0;

  let a = parseFloat(aStr);
  if (aStr.includes('%')) a = (a / 100) * 0.4;
  if (isNaN(a)) a = 0;

  let b = parseFloat(bStr);
  if (bStr.includes('%')) b = (b / 100) * 0.4;
  if (isNaN(b)) b = 0;

  return oklabToRgb(L, a, b, alphaStr);
}

function extractAndReplaceFunc(input: string, funcPrefix: string): string {
  let str = input;
  let idx = 0;
  while (true) {
    const lower = str.toLowerCase();
    const pos = lower.indexOf(funcPrefix, idx);
    if (pos === -1) break;

    const openParen = str.indexOf('(', pos);
    if (openParen === -1) break;

    let depth = 1;
    let curr = openParen + 1;
    while (curr < str.length && depth > 0) {
      if (str[curr] === '(') depth++;
      else if (str[curr] === ')') depth--;
      curr++;
    }

    const contents = str.substring(openParen + 1, curr - 1);
    
    let replacement = 'rgb(0, 0, 0)';
    try {
      const slashParts = contents.split('/');
      const mainParts = slashParts[0].trim().split(/[\s,]+/);
      const alphaStr = slashParts[1] ? slashParts[1].trim() : mainParts[3];

      if (funcPrefix.startsWith('oklch') && mainParts.length >= 3) {
        replacement = parseAndConvertOklch(mainParts[0], mainParts[1], mainParts[2], alphaStr);
      } else if ((funcPrefix.startsWith('oklab') || funcPrefix.startsWith('lab')) && mainParts.length >= 3) {
        replacement = parseAndConvertOklab(mainParts[0], mainParts[1], mainParts[2], alphaStr);
      } else {
        replacement = 'rgb(0, 0, 0)';
      }
    } catch {
      replacement = 'rgb(0, 0, 0)';
    }

    str = str.substring(0, pos) + replacement + str.substring(curr);
    idx = pos + replacement.length;
  }
  return str;
}

/**
 * Replaces any oklch(...), oklab(...), lab(...), lch(...) or modern color() function with valid rgb(...) / rgba(...)
 */
export function sanitizeOklchInString(input: string): string {
  if (!input || typeof input !== 'string') return input;
  if (!input.includes('oklch') && !input.includes('oklab') && !input.includes('color(') && !input.includes('lab(') && !input.includes('lch(')) {
    return input;
  }

  let result = input;

  result = extractAndReplaceFunc(result, 'oklch(');
  result = extractAndReplaceFunc(result, 'oklab(');
  result = extractAndReplaceFunc(result, 'lab(');
  result = extractAndReplaceFunc(result, 'lch(');
  result = extractAndReplaceFunc(result, 'color(');

  // Fail-safe catch-all: strip ANY remaining oklab/oklch/lab/lch/color function calls so html2canvas never throws
  result = result.replace(/oklab\([^)]*\)/gi, 'rgb(0, 0, 0)');
  result = result.replace(/oklch\([^)]*\)/gi, 'rgb(0, 0, 0)');
  result = result.replace(/lab\([^)]*\)/gi, 'rgb(0, 0, 0)');
  result = result.replace(/lch\([^)]*\)/gi, 'rgb(0, 0, 0)');
  result = result.replace(/color\([^)]*\)/gi, 'rgb(0, 0, 0)');
  result = result.replace(/oklab/gi, 'rgb');
  result = result.replace(/oklch/gi, 'rgb');

  return result;
}

/**
 * Sanitizes all elements, styles, and attributes in the cloned document
 */
export function fixOklchColorsForHtml2Canvas(doc: Document) {
  // 0. Inject high-priority fallback style tag to neutralize any oklab/oklch CSS variables
  try {
    const overrideStyle = doc.createElement('style');
    overrideStyle.textContent = `
      *, ::before, ::after {
        --tw-ring-color: rgb(0,0,0) !important;
        --tw-border-opacity: 1 !important;
        --tw-bg-opacity: 1 !important;
      }
    `;
    if (doc.head) {
      doc.head.insertBefore(overrideStyle, doc.head.firstChild);
    }
  } catch {
    // Ignore
  }

  const sanitizeCssRule = (rule: any) => {
    if (!rule) return;

    if (rule.cssRules) {
      try {
        Array.from(rule.cssRules).forEach((child: any) => sanitizeCssRule(child));
      } catch {
        // Ignore
      }
    }

    if (rule.style) {
      try {
        if (typeof rule.style.cssText === 'string' && (
          rule.style.cssText.includes('oklch') ||
          rule.style.cssText.includes('oklab') ||
          rule.style.cssText.includes('color(') ||
          rule.style.cssText.includes('lab(') ||
          rule.style.cssText.includes('lch(')
        )) {
          rule.style.cssText = sanitizeOklchInString(rule.style.cssText);
        }
      } catch {
        // Ignore
      }
    }
  };

  // 1. Sanitize all <style> tag text contents in cloned document
  const styleElements = doc.querySelectorAll('style');
  styleElements.forEach(styleEl => {
    if (
      styleEl.textContent &&
      (styleEl.textContent.includes('oklch') ||
        styleEl.textContent.includes('oklab') ||
        styleEl.textContent.includes('color(') ||
        styleEl.textContent.includes('lab(') ||
        styleEl.textContent.includes('lch('))
    ) {
      styleEl.textContent = sanitizeOklchInString(styleEl.textContent);
    }
  });

  // 2. Sanitize styleSheets cssRules if accessible (recursively)
  try {
    Array.from(doc.styleSheets).forEach(sheet => {
      try {
        const rules = sheet.cssRules || sheet.rules;
        if (!rules) return;
        Array.from(rules).forEach((rule: any) => sanitizeCssRule(rule));
      } catch {
        // Cross-origin stylesheet security exception - ignore
      }
    });
  } catch {
    // Ignore
  }

  // 3. Sanitize inline style attributes and computed styles on all elements
  const allElements = doc.querySelectorAll('*');
  const colorProps = [
    'color',
    'backgroundColor',
    'borderColor',
    'borderTopColor',
    'borderRightColor',
    'borderBottomColor',
    'borderLeftColor',
    'outlineColor',
    'fill',
    'stroke',
    'stopColor',
    'boxShadow',
    'textDecorationColor'
  ];

  allElements.forEach(el => {
    const htmlEl = el as HTMLElement;
    if (!htmlEl) return;

    // Fix style attribute string
    const styleAttr = htmlEl.getAttribute('style');
    if (
      styleAttr &&
      (styleAttr.includes('oklch') ||
        styleAttr.includes('oklab') ||
        styleAttr.includes('color(') ||
        styleAttr.includes('lab(') ||
        styleAttr.includes('lch('))
    ) {
      htmlEl.setAttribute('style', sanitizeOklchInString(styleAttr));
    }

    // Fix SVG presentation attributes
    ['fill', 'stroke', 'stop-color'].forEach(attr => {
      const val = htmlEl.getAttribute(attr);
      if (
        val &&
        (val.includes('oklch') ||
          val.includes('oklab') ||
          val.includes('color(') ||
          val.includes('lab(') ||
          val.includes('lch('))
      ) {
        htmlEl.setAttribute(attr, sanitizeOklchInString(val));
      }
    });

    // Fix computed styles
    if (doc.defaultView) {
      try {
        const computed = doc.defaultView.getComputedStyle(htmlEl);
        if (computed) {
          colorProps.forEach(prop => {
            const val = computed.getPropertyValue(prop);
            if (
              val &&
              (val.includes('oklch') ||
                val.includes('oklab') ||
                val.includes('color(') ||
                val.includes('lab(') ||
                val.includes('lch('))
            ) {
              const fixedVal = sanitizeOklchInString(val);
              htmlEl.style.setProperty(prop, fixedVal, 'important');
            }
          });
        }
      } catch {
        // Ignore
      }
    }
  });
}

/**
 * Safe html2canvas wrapper that converts oklch/oklab colors before and during rendering
 */
export async function safeHtml2Canvas(
  element: HTMLElement,
  options?: Partial<Html2CanvasOptions>
): Promise<HTMLCanvasElement> {
  const userOnClone = options?.onclone;

  const width = Math.max(element.scrollWidth || 0, element.offsetWidth || 0, 800);
  const height = Math.max(element.scrollHeight || 0, element.offsetHeight || 0, 600);

  const combinedOptions: Partial<Html2CanvasOptions> = {
    scale: 2.5,
    useCORS: true,
    logging: false,
    backgroundColor: '#ffffff',
    windowWidth: width,
    windowHeight: height,
    ...options,
    onclone: (clonedDoc, clonedEl) => {
      // Fix oklch / oklab colors in the cloned DOM tree
      fixOklchColorsForHtml2Canvas(clonedDoc);

      if (userOnClone) {
        userOnClone(clonedDoc, clonedEl);
      }
    }
  };

  const { default: html2canvas } = await import('html2canvas');
  return await html2canvas(element, combinedOptions);
}

/**
 * Captures an HTML document container and generates a crisp multi-page or single-page PDF download
 */
export async function exportElementToPdf(
  element: HTMLElement | null,
  filename: string,
  options?: PdfExportOptions
): Promise<boolean> {
  if (!element) {
    console.error('exportElementToPdf: Target element container not provided or null.');
    return false;
  }

  try {
    const scale = options?.scale ?? 2.5;
    const margin = options?.marginMm ?? 8;

    const canvas = await safeHtml2Canvas(element, {
      scale: scale,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff'
    });

    if (!canvas || canvas.width === 0 || canvas.height === 0) {
      throw new Error('Rendered canvas is empty or invalid.');
    }

    const imgData = canvas.toDataURL('image/png', 1.0);
    const isLandscape = options?.orientation
      ? options.orientation === 'landscape'
      : canvas.width > canvas.height;

    const { default: jsPDF } = await import('jspdf');
    const pdf = new jsPDF({
      orientation: isLandscape ? 'landscape' : 'portrait',
      unit: 'mm',
      format: options?.format || 'a4'
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();

    const printableWidth = pageWidth - margin * 2;
    const printableHeight = pageHeight - margin * 2;

    const imgWidth = printableWidth;
    const imgHeight = (canvas.height * printableWidth) / canvas.width;

    if (imgHeight <= printableHeight) {
      // Single Page Fit
      const posX = margin;
      const posY = margin + (printableHeight - imgHeight) / 2;
      pdf.addImage(imgData, 'PNG', posX, posY, imgWidth, imgHeight, undefined, 'FAST');
    } else {
      // Multi-page slicing
      let heightLeft = imgHeight;
      let position = margin;

      pdf.addImage(imgData, 'PNG', margin, position, imgWidth, imgHeight, undefined, 'FAST');
      heightLeft -= printableHeight;

      while (heightLeft > 0) {
        position = margin - (imgHeight - heightLeft);
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', margin, position, imgWidth, imgHeight, undefined, 'FAST');
        heightLeft -= printableHeight;
      }
    }

    const finalName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
    pdf.save(finalName);

    return true;
  } catch (error) {
    console.error('PDF generation error:', error);
    // Print fallback if window print is available
    return false;
  }
}

/**
 * Universal safe print trigger with iframe fallback
 */
export function printElementOrWindow(elementId?: string) {
  try {
    window.focus();
    if (elementId) {
      const el = document.getElementById(elementId);
      if (el) {
        el.scrollIntoView({ behavior: 'instant', block: 'start' });
      }
    }
    window.print();
  } catch (err) {
    console.error('Print trigger error:', err);
  }
}
