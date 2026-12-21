-- Only for a disposable, already initialized A14 development preview.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
    IF current_database() <> 'a14_drill' OR (SELECT count(*) FROM stock_items) <> 32
       OR NOT EXISTS (SELECT FROM stock_items WHERE code='MA-0001' AND model_name='AMD Ryzen 5 5600')
    THEN RAISE EXCEPTION 'Expected a fresh A14 preview database'; END IF;
END $$;

-- Create one available unit per synthetic model, no sample sales or duplicated serials.
WITH samples AS (
    SELECT row_number() OVER (ORDER BY code) AS n, s.* FROM stock_items s
), added AS (
    INSERT INTO stock_items (id,code,condition,model_name,model_key,price,has_box,is_hidden,
        created_at_utc,updated_at_utc,slug,category_id,brand_id,specs)
    SELECT gen_random_uuid(), 'MA-' || (200000 + i), s.condition,
        left(s.model_name, 135) || ' A14 ' || i, left(s.model_key,135) || 'a14' || i,
        1000 + i % 20000, s.has_box, false, now() - i * interval '1 second', now(),
        'a14-sample-' || i, s.category_id, s.brand_id, s.specs
    FROM generate_series(1,99968) i JOIN samples s ON s.n = (i-1) % 32 + 1
    RETURNING id,model_name,condition,price
)
INSERT INTO inventory_units (id,name,condition,acquisition_cost,status,received_at_utc,
    created_at_utc,stock_item_id,source_type)
SELECT gen_random_uuid(),model_name,condition,price - 300,'Available',now(),now(),id,'Company'
FROM added;
-- Three synthetic photo references meet the publish rule. No binary image load is measured.
UPDATE stock_items s SET photos = (
    SELECT jsonb_agg(jsonb_build_object('storageKey','products/' || s.id || '/' || n || '.webp',
        'thumbnailStorageKey','products/' || s.id || '/' || n || '-thumb.webp'))
    FROM generate_series(1,3) n
) WHERE s.slug LIKE 'a14-sample-%';
COMMIT;
ANALYZE stock_items;
ANALYZE inventory_units;
