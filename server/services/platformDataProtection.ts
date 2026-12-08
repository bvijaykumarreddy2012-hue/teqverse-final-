import { db } from '../db/connection';

/**
 * Transactional change journal for every public application table.
 *
 * The trigger writes the before/after row image in the same PostgreSQL
 * transaction as the application write. A failed journal insert therefore
 * fails the originating write instead of silently losing the recovery event.
 */
export async function ensurePlatformDataProtectionSchema(): Promise<void> {
  if (db.engine !== 'PostgreSQL') {
    throw new Error('Platform data protection requires the authoritative PostgreSQL database.');
  }

  await db.query(`
    CREATE TABLE IF NOT EXISTS teqverse_data_change_events (
      event_id BIGSERIAL PRIMARY KEY,
      table_schema VARCHAR(128) NOT NULL,
      table_name VARCHAR(128) NOT NULL,
      operation VARCHAR(8) NOT NULL CHECK (operation IN ('INSERT','UPDATE','DELETE')),
      institution_id VARCHAR(128),
      row_key TEXT NOT NULL,
      old_row JSONB,
      new_row JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await db.query('CREATE INDEX IF NOT EXISTS idx_teqverse_change_events_tenant_created ON teqverse_data_change_events(institution_id, created_at)');
  await db.query('CREATE INDEX IF NOT EXISTS idx_teqverse_change_events_created ON teqverse_data_change_events(created_at)');

  await db.query(`
    CREATE OR REPLACE FUNCTION teqverse_capture_data_change() RETURNS trigger AS $$
    DECLARE
      v_old JSONB;
      v_new JSONB;
      v_row JSONB;
      v_institution_id VARCHAR(128);
      v_row_key TEXT;
    BEGIN
      IF TG_OP = 'INSERT' THEN
        v_new := to_jsonb(NEW);
        v_row := v_new;
      ELSIF TG_OP = 'UPDATE' THEN
        v_old := to_jsonb(OLD);
        v_new := to_jsonb(NEW);
        v_row := v_new;
      ELSE
        v_old := to_jsonb(OLD);
        v_row := v_old;
      END IF;

      v_institution_id := COALESCE(NULLIF(v_new->>'institution_id',''), NULLIF(v_old->>'institution_id',''));
      v_row_key := COALESCE(NULLIF(v_row->>'id',''), md5(v_row::text));

      INSERT INTO teqverse_data_change_events
        (table_schema, table_name, operation, institution_id, row_key, old_row, new_row)
      VALUES
        (TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP, v_institution_id, v_row_key, v_old, v_new);

      IF TG_OP = 'DELETE' THEN
        RETURN OLD;
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `);

  // Reconcile triggers on every startup so tables introduced by later releases
  // are automatically protected without maintaining a fragile manual list.
  await db.query(`
    DO $$
    DECLARE
      item RECORD;
    BEGIN
      FOR item IN
        SELECT t.table_name
          FROM information_schema.tables t
         WHERE t.table_schema = 'public'
           AND t.table_type = 'BASE TABLE'
           AND t.table_name <> 'teqverse_data_change_events'
           AND t.table_name NOT LIKE 'developer_backup_%'
           AND t.table_name NOT LIKE 'developer_platform_backup_%'
      LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS teqverse_capture_data_change ON public.%I', item.table_name);
        EXECUTE format(
          'CREATE TRIGGER teqverse_capture_data_change AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION teqverse_capture_data_change()',
          item.table_name
        );
      END LOOP;
    END;
    $$
  `);
}
