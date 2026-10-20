import { Request, Response, NextFunction } from 'express';

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const clientHits = new Map<string, RateLimitRecord>();

export function rateLimiter(options: { windowMs: number; maxHits: number; message?: string }) {
  const { windowMs, maxHits, message = 'Too many requests, please try again later.' } = options;

  return (req: Request, res: Response, next: NextFunction): void => {
    const forwarded = req.headers['x-forwarded-for'];
    const clientIp = (Array.isArray(forwarded) ? forwarded[0] : (forwarded as string)?.split(',')[0]?.trim()) ||
                     req.socket?.remoteAddress ||
                     (req as any).ip ||
                     'unknown-client';
    const key = `${req.path}:${clientIp}`;
    const now = Date.now();

    const record = clientHits.get(key);

    if (!record || now > record.resetAt) {
      clientHits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    record.count += 1;

    if (record.count > maxHits) {
      const retryAfterSeconds = Math.ceil((record.resetAt - now) / 1000);
      res.setHeader('Retry-After', retryAfterSeconds);
      res.status(429).json({
        error: message,
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds
      });
      return;
    }

    next();
  };
}
