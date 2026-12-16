using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M72_PerformanceIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                CREATE INDEX IF NOT EXISTS ix_store_orders_user_account ON store_orders (user_account_id) WHERE user_account_id IS NOT NULL;
                CREATE INDEX IF NOT EXISTS ix_store_orders_status_updated ON store_orders (status, updated_at_utc DESC);
                CREATE INDEX IF NOT EXISTS ix_store_orders_fulfillment_status ON store_orders (fulfillment_method, status);
                CREATE INDEX IF NOT EXISTS ix_inventory_units_stock_status_received ON inventory_units (stock_item_id, status, received_at_utc);
                CREATE INDEX IF NOT EXISTS ix_inventory_units_receipt_id ON inventory_units (receipt_id) WHERE receipt_id IS NOT NULL;
                CREATE INDEX IF NOT EXISTS ix_order_item_components_unit_id ON order_item_components (unit_id);
                CREATE INDEX IF NOT EXISTS ix_order_returns_order_id ON order_returns (order_id) WHERE order_id IS NOT NULL;
                CREATE INDEX IF NOT EXISTS ix_order_returns_unit_id ON order_returns (unit_id) WHERE unit_id IS NOT NULL;
                CREATE INDEX IF NOT EXISTS ix_partner_earnings_order_id ON partner_earnings (order_id) WHERE order_id IS NOT NULL;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DROP INDEX IF EXISTS ix_store_orders_user_account;
                DROP INDEX IF EXISTS ix_store_orders_status_updated;
                DROP INDEX IF EXISTS ix_store_orders_fulfillment_status;
                DROP INDEX IF EXISTS ix_inventory_units_stock_status_received;
                DROP INDEX IF EXISTS ix_inventory_units_receipt_id;
                DROP INDEX IF EXISTS ix_order_item_components_unit_id;
                DROP INDEX IF EXISTS ix_order_returns_order_id;
                DROP INDEX IF EXISTS ix_order_returns_unit_id;
                DROP INDEX IF EXISTS ix_partner_earnings_order_id;
                """);
        }
    }
}
