using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M74_PartialDisplayAndFinancialHardening : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_order_events_store_orders_order_id",
                table: "order_events");

            migrationBuilder.DropForeignKey(
                name: "FK_order_item_components_order_items_order_item_id",
                table: "order_item_components");

            migrationBuilder.DropForeignKey(
                name: "FK_order_items_store_orders_order_id",
                table: "order_items");

            migrationBuilder.DropForeignKey(
                name: "FK_order_payments_store_orders_order_id",
                table: "order_payments");

            migrationBuilder.AddColumn<string>(
                name: "missing_snapshot",
                table: "stocktake_sessions",
                type: "jsonb",
                nullable: false,
                defaultValueSql: "'[]'::jsonb");

            migrationBuilder.AddColumn<int>(
                name: "max_displayed_count",
                table: "stock_items",
                type: "integer",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ux_stocktake_scans_session_unit",
                table: "stocktake_scans",
                columns: new[] { "session_id", "unit_id" },
                unique: true,
                filter: "unit_id IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "ck_stock_items_max_displayed",
                table: "stock_items",
                sql: "max_displayed_count IS NULL OR max_displayed_count >= 0");

            migrationBuilder.AddForeignKey(
                name: "FK_order_events_store_orders_order_id",
                table: "order_events",
                column: "order_id",
                principalTable: "store_orders",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_order_item_components_order_items_order_item_id",
                table: "order_item_components",
                column: "order_item_id",
                principalTable: "order_items",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_order_items_store_orders_order_id",
                table: "order_items",
                column: "order_id",
                principalTable: "store_orders",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_order_payments_store_orders_order_id",
                table: "order_payments",
                column: "order_id",
                principalTable: "store_orders",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_order_events_store_orders_order_id",
                table: "order_events");

            migrationBuilder.DropForeignKey(
                name: "FK_order_item_components_order_items_order_item_id",
                table: "order_item_components");

            migrationBuilder.DropForeignKey(
                name: "FK_order_items_store_orders_order_id",
                table: "order_items");

            migrationBuilder.DropForeignKey(
                name: "FK_order_payments_store_orders_order_id",
                table: "order_payments");

            migrationBuilder.DropIndex(
                name: "ux_stocktake_scans_session_unit",
                table: "stocktake_scans");

            migrationBuilder.DropCheckConstraint(
                name: "ck_stock_items_max_displayed",
                table: "stock_items");

            migrationBuilder.DropColumn(
                name: "missing_snapshot",
                table: "stocktake_sessions");

            migrationBuilder.DropColumn(
                name: "max_displayed_count",
                table: "stock_items");

            migrationBuilder.AddForeignKey(
                name: "FK_order_events_store_orders_order_id",
                table: "order_events",
                column: "order_id",
                principalTable: "store_orders",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_order_item_components_order_items_order_item_id",
                table: "order_item_components",
                column: "order_item_id",
                principalTable: "order_items",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_order_items_store_orders_order_id",
                table: "order_items",
                column: "order_id",
                principalTable: "store_orders",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_order_payments_store_orders_order_id",
                table: "order_payments",
                column: "order_id",
                principalTable: "store_orders",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);
        }
    }
}
