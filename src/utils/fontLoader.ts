/**
 * Google Fonts Loader & Typographic System for School Branding
 * Dynamically loads and applies curated Google Fonts across reports, certificates, ID cards, and UI.
 */

export interface GoogleFontOption {
  id: string;
  name: string;
  category: 'Serif' | 'Sans-Serif' | 'Display' | 'Slab';
  googleFontFamily: string;
  weights: string[];
  description: string;
  recommendedFor: string;
  previewSample: string;
}

export const CURATED_GOOGLE_FONTS: GoogleFontOption[] = [
  {
    id: 'outfit',
    name: 'Outfit',
    category: 'Sans-Serif',
    googleFontFamily: 'Outfit',
    weights: ['400', '500', '600', '700', '800', '900'],
    description: 'Contemporary geometric sans with friendly warmth and stellar clarity.',
    recommendedFor: 'Modern K-12 Academies & STEM Institutions',
    previewSample: 'Excellence in Education & Innovation'
  },
  {
    id: 'inter',
    name: 'Inter',
    category: 'Sans-Serif',
    googleFontFamily: 'Inter',
    weights: ['400', '500', '600', '700', '800'],
    description: 'Precision Swiss-style grotesque designed for supreme legibility on digital & print.',
    recommendedFor: 'Executive Passports, Examination Sheets & Official Daybooks',
    previewSample: 'Official Academic Progress & Examination Register'
  },
  {
    id: 'cinzel',
    name: 'Cinzel',
    category: 'Serif',
    googleFontFamily: 'Cinzel',
    weights: ['400', '600', '700', '800', '900'],
    description: 'Regal Roman proportions inspired by classic stone engraving and scholarly heritage.',
    recommendedFor: 'Convocations, Graduation Diplomas & Honor Certificates',
    previewSample: 'DIPLOMA OF MERIT & DISTINCTION'
  },
  {
    id: 'merriweather',
    name: 'Merriweather',
    category: 'Serif',
    googleFontFamily: 'Merriweather',
    weights: ['300', '400', '700', '900'],
    description: 'Pleasant, highly readable literary serif with generous x-height and sturdy serifs.',
    recommendedFor: 'Formal Report Cards, Official Notices & Student Charters',
    previewSample: 'Academic Excellence and Scholastic Achievement'
  },
  {
    id: 'playfair',
    name: 'Playfair Display',
    category: 'Display',
    googleFontFamily: 'Playfair Display',
    weights: ['400', '600', '700', '800', '900'],
    description: 'High-contrast transitional serif reminiscent of the Enlightenment and prestigious academies.',
    recommendedFor: 'School Crests, Anniversary Certificates & Gold Medals',
    previewSample: 'Annual Convocation & Laureate Honors'
  },
  {
    id: 'montserrat',
    name: 'Montserrat',
    category: 'Sans-Serif',
    googleFontFamily: 'Montserrat',
    weights: ['400', '500', '600', '700', '800', '900'],
    description: 'Distinguished urban sans with iconic architectural symmetry and bold authority.',
    recommendedFor: 'Student ID Cards, Campus Signage & Faculty Badges',
    previewSample: 'STUDENT IDENTITY CREDENTIAL // OFFICIAL PASS'
  },
  {
    id: 'plus-jakarta',
    name: 'Plus Jakarta Sans',
    category: 'Sans-Serif',
    googleFontFamily: 'Plus Jakarta Sans',
    weights: ['400', '500', '600', '700', '800'],
    description: 'Clean modern neo-grotesque optimized for data tables, invoices, and metrics.',
    recommendedFor: 'Fee Treasury Invoices, Financial Receipts & Timetables',
    previewSample: 'Official Fee Treasury Voucher & Audit Receipt'
  },
  {
    id: 'cormorant',
    name: 'Cormorant Garamond',
    category: 'Serif',
    googleFontFamily: 'Cormorant Garamond',
    weights: ['400', '500', '600', '700'],
    description: 'Fine classical Renaissance aesthetics with poetic elegance and traditional dignity.',
    recommendedFor: 'Transfer Certificates (TC), Bonafide Credentials & Awards',
    previewSample: 'Certified Institution of Scholastic Heritage'
  },
  {
    id: 'roboto-slab',
    name: 'Roboto Slab',
    category: 'Slab',
    googleFontFamily: 'Roboto Slab',
    weights: ['400', '500', '600', '700', '800'],
    description: 'Robust geometric slab serif combining modern structure with collegiate tradition.',
    recommendedFor: 'Sports Day Certificates, Bus Passes & Library Cards',
    previewSample: 'Official Campus Accreditation & Record'
  },
  {
    id: 'space-grotesk',
    name: 'Space Grotesk',
    category: 'Sans-Serif',
    googleFontFamily: 'Space Grotesk',
    weights: ['400', '500', '600', '700'],
    description: 'Tech-centric proportional sans with distinct character and futuristic clarity.',
    recommendedFor: 'Robotics & STEM Labs, Technical Institutes & Coding Academies',
    previewSample: 'Advanced Science, Robotics & Computing Academy'
  }
];

/**
 * Dynamically loads a Google Font into the page head if not already present
 */
export function loadGoogleFont(fontName?: string) {
  if (typeof window === 'undefined' || !fontName) return;

  const font = CURATED_GOOGLE_FONTS.find(
    f => f.googleFontFamily.toLowerCase() === fontName.toLowerCase() || f.name.toLowerCase() === fontName.toLowerCase()
  );

  const targetFont = font ? font.googleFontFamily : fontName;
  const linkId = `google-font-${targetFont.replace(/\s+/g, '-').toLowerCase()}`;

  if (document.getElementById(linkId)) return;

  try {
    const formattedFamily = targetFont.replace(/\s+/g, '+');
    const link = document.createElement('link');
    link.id = linkId;
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${formattedFamily}:ital,wght@0,300..900;1,300..900&display=swap`;
    document.head.appendChild(link);
  } catch (e) {
    console.warn('Could not inject Google Font link', e);
  }
}

/**
 * Returns the CSS font-family declaration string for a given font name
 */
export function getFontFamilyCss(fontName?: string): string {
  if (!fontName) return "'Outfit', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

  const font = CURATED_GOOGLE_FONTS.find(
    f => f.googleFontFamily.toLowerCase() === fontName.toLowerCase() || f.name.toLowerCase() === fontName.toLowerCase()
  );

  const targetFont = font ? font.googleFontFamily : fontName;
  return `'${targetFont}', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
}
