import { getMigrationDb } from '../db/connection';

/**
 * Transactional change journal for every public application table.
 *
 * The trigger writes the before/after row image in the same PostgreSQL
 * transaction as the application write. A failed journal insert therefore
 * fails the originating write instead of silently losing the recovery event.
 */
export async function ensurePlatformDataProtectionSchema(): Promise<void> {
  const migrationDb = getMigrationDb();
  if (migrationDb.engine !== 'PostgreSQL') {
    throw new Error('Platform data protection requires the authoritative PostgreSQL database.');
  }

  await migrationDb.query(`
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
  await migrationDb.query('CREATE INDEX IF NOT EXISTS idx_teqverse_change_events_tenant_created ON teqverse_data_change_events(institution_id, created_at)');
  await migrationDb.query('CREATE INDEX IF NOT EXISTS idx_teqverse_change_events_created ON teqverse_data_change_events(created_at)');

  await migrationDb.query(`
    CREATE OR REPLACE FUNCTION public.teqverse_capture_data_change() RETURNS trigger AS $$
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

      INSERT INTO public.teqverse_data_change_events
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

  // Institution removal would cascade into users, students, fees, documents, and licenses.
  // Expiration/suspension must be represented as state changes, never physical deletion.
  await migrationDb.query(`
    CREATE OR REPLACE FUNCTION public.teqverse_block_institution_hard_delete() RETURNS trigger AS $function$
    BEGIN
      RAISE EXCEPTION 'Institution hard deletion is disabled; archive or deactivate the institution instead.'
        USING ERRCODE = '55000';
    END;
    $function$ LANGUAGE plpgsql
  `);
  await migrationDb.query(`
    DO $do$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_teqverse_block_institution_delete' AND tgrelid='public.institutions'::regclass) THEN
        CREATE TRIGGER trg_teqverse_block_institution_delete
        BEFORE DELETE ON public.institutions FOR EACH ROW
        EXECUTE FUNCTION public.teqverse_block_institution_hard_delete();
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_teqverse_block_institution_truncate' AND tgrelid='institutions'::regclass) THEN
        CREATE TRIGGER trg_teqverse_block_institution_truncate
        BEFORE TRUNCATE ON public.institutions FOR EACH STATEMENT
        EXECUTE FUNCTION public.teqverse_block_institution_hard_delete();
      END IF;
    END;
    $do$
  `);

  // TRUNCATE bypasses row-level change capture. Block it for every table so bulk
  // wipes cannot bypass the transactional journal or silently destroy recovery history.
  await migrationDb.query(`
    CREATE OR REPLACE FUNCTION public.teqverse_block_unjournaled_truncate() RETURNS trigger AS $function$
    BEGIN
      RAISE EXCEPTION 'TRUNCATE is disabled for protected TEQVERSE data tables.'
        USING ERRCODE = '55000';
    END;
    $function$ LANGUAGE plpgsql
  `);
  await migrationDb.query(`
    DO $do$
    DECLARE item RECORD;
    BEGIN
      FOR item IN
        SELECT table_name FROM information_schema.tables
         WHERE table_schema='public' AND table_type='BASE TABLE'
      LOOP
        IF NOT EXISTS (
          SELECT 1 FROM pg_trigger
           WHERE tgname='trg_teqverse_block_truncate'
             AND tgrelid=format('public.%I',item.table_name)::regclass
             AND NOT tgisinternal
        ) THEN
          EXECUTE format(
            'CREATE TRIGGER trg_teqverse_block_truncate BEFORE TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.teqverse_block_unjournaled_truncate()',
            item.table_name
          );
        END IF;
      END LOOP;
    END;
    $do$
  `);

  // Reconcile triggers on every startup so tables introduced by later releases
  // are automatically protected without maintaining a fragile manual list.
  await migrationDb.query(`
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
        IF NOT EXISTS (
          SELECT 1 FROM pg_trigger
           WHERE tgname = 'teqverse_capture_data_change'
             AND tgrelid = format('public.%I', item.table_name)::regclass
             AND NOT tgisinternal
        ) THEN
          EXECUTE format(
            'CREATE TRIGGER teqverse_capture_data_change AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.teqverse_capture_data_change()',
            item.table_name
          );
        END IF;
      END LOOP;
    END;
    $$
  `);
}
