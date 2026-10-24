/**
 * TEQVERSE School Management ERP — Authoritative Identity & Username Validation Policy
 * Enforces identical client-side and server-side rules for usernames, emails, and mobile numbers.
 */

export interface UsernameValidationResult {
  valid: boolean;
  code?:
    | 'EMPTY_USERNAME'
    | 'USERNAME_CONTAINS_WHITESPACE'
    | 'UNICODE_LOOKALIKE_FORBIDDEN'
    | 'INVALID_LENGTH'
    | 'INVALID_CHARACTERS'
    | 'PUNCTUATION_ONLY'
    | 'LEADING_OR_TRAILING_PUNCTUATION'
    | 'CONSECUTIVE_PUNCTUATION'
    | 'MULTIPLE_AT_SYMBOLS';
  error?: string;
  normalized?: string;
}

export type LoginIdentifierType = 'username' | 'email' | 'mobile' | 'invalid';

export interface ParsedLoginIdentifier {
  type: LoginIdentifierType;
  raw: string;
  normalized: string;
  digitsOnly?: string;
  error?: string;
}

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 64;

/**
 * Mandatory allowed-character rule from specification:
 * Allows English letters A-Z, a-z, digits 0-9, period '.', and at-sign '@'.
 * Rejects spaces, underscores, hyphens, and all other special characters.
 */
export const ALLOWED_USERNAME_REGEX = /^[A-Za-z0-9.@]+$/;

/**
 * Validates a username against all mandatory character, length, punctuation, and Unicode rules.
 * Never silently transforms an invalid username into a different identifier.
 */
export function validateUsername(input: unknown): UsernameValidationResult {
  if (typeof input !== 'string' || input.length === 0) {
    return {
      valid: false,
      code: 'EMPTY_USERNAME',
      error: 'Username is required.'
    };
  }

  // 1. Reject leading, trailing, or internal whitespace before trimming
  if (input !== input.trim() || /\s/.test(input)) {
    return {
      valid: false,
      code: 'USERNAME_CONTAINS_WHITESPACE',
      error: 'Username must not contain spaces or leading/trailing whitespace.'
    };
  }

  // 2. Reject non-ASCII / Unicode homoglyphs or NFKC normalization tricks
  if (/[^\x21-\x7E]/.test(input) || input.normalize('NFKC') !== input) {
    return {
      valid: false,
      code: 'UNICODE_LOOKALIKE_FORBIDDEN',
      error: 'Username must contain only standard ASCII English letters, digits, "." or "@".'
    };
  }

  // 3. Enforce allowed characters: ^[A-Za-z0-9.@]+$
  if (!ALLOWED_USERNAME_REGEX.test(input)) {
    return {
      valid: false,
      code: 'INVALID_CHARACTERS',
      error: 'Username may only contain English letters (A-Z, a-z), digits (0-9), "." and "@". Underscores, hyphens, spaces, and other symbols are not allowed.'
    };
  }

  // 4. Enforce minimum and maximum length
  if (input.length < USERNAME_MIN_LENGTH || input.length > USERNAME_MAX_LENGTH) {
    return {
      valid: false,
      code: 'INVALID_LENGTH',
      error: `Username must be between ${USERNAME_MIN_LENGTH} and ${USERNAME_MAX_LENGTH} characters long.`
    };
  }

  // 5. Reject usernames containing only punctuation
  if (!/[A-Za-z0-9]/.test(input)) {
    return {
      valid: false,
      code: 'PUNCTUATION_ONLY',
      error: 'Username must include at least one alphanumeric character (A-Z, a-z, 0-9).'
    };
  }

  // 6. Reject leading or trailing punctuation ('.' or '@')
  if (/^[.@]|[.@]$/.test(input)) {
    return {
      valid: false,
      code: 'LEADING_OR_TRAILING_PUNCTUATION',
      error: 'Username cannot start or end with "." or "@".'
    };
  }

  // 7. Reject consecutive punctuation ('..', '@@', '.@', '@.')
  if (/\.\.|@@|\.@|@\./.test(input)) {
    return {
      valid: false,
      code: 'CONSECUTIVE_PUNCTUATION',
      error: 'Username cannot contain consecutive punctuation characters such as ".." or ".@".'
    };
  }

  // 8. Reject multiple '@' symbols
  const atCount = (input.match(/@/g) || []).length;
  if (atCount > 1) {
    return {
      valid: false,
      code: 'MULTIPLE_AT_SYMBOLS',
      error: 'Username cannot contain more than one "@" character.'
    };
  }

  return {
    valid: true,
    normalized: input.toLowerCase()
  };
}

/**
 * Normalizes a phone/mobile number for consistent lookup.
 * Extracts digits and returns the canonical 10-digit subscriber number (or 7-15 digit E.164 core).
 */
export function normalizeMobileNumber(phoneInput: string): string | null {
  if (typeof phoneInput !== 'string') return null;
  const trimmed = phoneInput.trim();
  if (!trimmed) return null;
  // Must only contain phone characters: digits, +, -, spaces, parentheses
  if (!/^[+\d\s\-()]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return null;
  // Normalize Indian +91 / 91 prefix with 10-digit mobile to canonical last 10 digits
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

/**
 * Classifies and normalizes a login identifier into 'mobile', 'email', or 'username'.
 */
export function parseLoginIdentifier(rawInput: unknown): ParsedLoginIdentifier {
  if (typeof rawInput !== 'string' || !rawInput.trim()) {
    return {
      type: 'invalid',
      raw: typeof rawInput === 'string' ? rawInput : '',
      normalized: '',
      error: 'Please enter your username, email address, or mobile number.'
    };
  }

  const trimmed = rawInput.trim();

  // Check if input is a mobile number (starts with + or digits and has no letters or @)
  if (!/[A-Za-z@]/.test(trimmed)) {
    const normalizedPhone = normalizeMobileNumber(trimmed);
    if (normalizedPhone) {
      return {
        type: 'mobile',
        raw: trimmed,
        normalized: normalizedPhone,
        digitsOnly: normalizedPhone
      };
    }
    // Could be a numeric-only username if it obeys username rules
    const uCheck = validateUsername(trimmed);
    if (uCheck.valid) {
      return {
        type: 'username',
        raw: trimmed,
        normalized: uCheck.normalized!
      };
    }
    return {
      type: 'invalid',
      raw: trimmed,
      normalized: '',
      error: 'Invalid mobile number or username format.'
    };
  }

  // Check if input is a standard email address (contains @ and domain dot, may include hyphens/plus in email local-part)
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (emailRegex.test(trimmed)) {
    return {
      type: 'email',
      raw: trimmed,
      normalized: trimmed.toLowerCase()
    };
  }

  // Otherwise validate as a username (which also allows 'parent@school' or 'staff01@campus.in' or 'teacher.01')
  const usernameResult = validateUsername(trimmed);
  if (usernameResult.valid) {
    return {
      type: 'username',
      raw: trimmed,
      normalized: usernameResult.normalized!
    };
  }

  return {
    type: 'invalid',
    raw: trimmed,
    normalized: '',
    error: usernameResult.error || 'Invalid login identifier.'
  };
}
