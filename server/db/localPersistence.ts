import { db } from './connection';

/**
 * Thin compatibility wrapper over DatabaseAdapter's local fallback store
 * (used exclusively in non-production dev/test/desktop offline mode).
 * Production routes always require PostgreSQL and never fall back to local files.
 */
export const LocalPersistence = {
  readState(): Record<string, any> {
    return db.getLocalState() as Record<string, any>;
  },

  writeState(nextState: Record<string, any>): void {
    const current = db.getLocalState() as Record<string, any>;
    if (nextState && nextState !== current) {
      Object.assign(current, nextState);
    }
    db.saveLocalState();
  }
};
