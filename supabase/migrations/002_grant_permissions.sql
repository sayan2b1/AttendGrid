-- ============================================================================
-- Grant SQL schema, table, sequence, and function permissions for Supabase roles.
-- Access remains strictly governed by Row Level Security (RLS) policies.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE
    ON ALL TABLES IN SCHEMA public
    TO authenticated;

GRANT ALL
    ON ALL TABLES IN SCHEMA public
    TO service_role;

GRANT USAGE, SELECT
    ON ALL SEQUENCES IN SCHEMA public
    TO authenticated, service_role;

GRANT EXECUTE
    ON ALL FUNCTIONS IN SCHEMA public
    TO authenticated, service_role;
