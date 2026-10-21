import { Request } from 'express';

/**
 * Safely extracts client IP without triggering Express `req.ip` getter,
 * which crashes in serverless runtimes where `req.socket` is undefined.
 */
export function getClientIp(req: Request | any): string {
  try {
    const forwarded = req.headers?.['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.length > 0) {
      return forwarded.split(',')[0].trim();
    }
    if (Array.isArray(forwarded) && forwarded.length > 0) {
      return forwarded[0].trim();
    }
    if (req.socket && req.socket.remoteAddress) {
      return req.socket.remoteAddress;
    }
    if (req.connection && req.connection.remoteAddress) {
      return req.connection.remoteAddress;
    }
  } catch {
    // Safe fallback
  }
  return '127.0.0.1';
}
