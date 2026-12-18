using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M75_SearchAndScaleIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                CREATE EXTENSION IF NOT EXISTS pg_trgm;
                CREATE INDEX IF NOT EXISTS ix_stock_items_model_key_trgm
                    ON stock_items USING gin (model_key gin_trgm_ops);
                CREATE INDEX IF NOT EXISTS ix_stock_items_specs_gin
                    ON stock_items USING gin (specs jsonb_path_ops)
                    WHERE NOT is_hidden AND photo_count >= 3;
                CREATE INDEX IF NOT EXISTS ix_stock_items_published_slug
                    ON stock_items (slug)
                    WHERE NOT is_hidden AND photo_count >= 3;
                CREATE INDEX IF NOT EXISTS ix_stock_items_publish_schedule
                    ON stock_items (publish_at_utc)
                    WHERE publish_at_utc IS NOT NULL;
                CREATE INDEX IF NOT EXISTS ix_stock_items_unpublish_schedule
                    ON stock_items (unpublish_at_utc)
                    WHERE unpublish_at_utc IS NOT NULL;
                CREATE INDEX IF NOT EXISTS ix_inventory_units_available_stock_item
                    ON inventory_units (stock_item_id)
                    WHERE status = 'Available';
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DROP INDEX IF EXISTS ix_inventory_units_available_stock_item;
                DROP INDEX IF EXISTS ix_stock_items_unpublish_schedule;
                DROP INDEX IF EXISTS ix_stock_items_publish_schedule;
                DROP INDEX IF EXISTS ix_stock_items_published_slug;
                DROP INDEX IF EXISTS ix_stock_items_specs_gin;
                DROP INDEX IF EXISTS ix_stock_items_model_key_trgm;
                """);
        }
    }
}
