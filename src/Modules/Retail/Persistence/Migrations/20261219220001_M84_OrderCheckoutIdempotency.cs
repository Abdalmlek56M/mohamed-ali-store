using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M84_OrderCheckoutIdempotency : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "checkout_idempotency_key",
                table: "store_orders",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "checkout_request_hash",
                table: "store_orders",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ux_store_orders_checkout_idempotency",
                table: "store_orders",
                column: "checkout_idempotency_key",
                unique: true,
                filter: "checkout_idempotency_key IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ux_store_orders_checkout_idempotency",
                table: "store_orders");

            migrationBuilder.DropColumn(
                name: "checkout_idempotency_key",
                table: "store_orders");

            migrationBuilder.DropColumn(
                name: "checkout_request_hash",
                table: "store_orders");
        }
    }
}
