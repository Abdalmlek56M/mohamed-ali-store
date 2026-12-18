using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M77_OrderReturnsPartialUniqueIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ux_order_returns_item_unit",
                table: "order_returns");

            migrationBuilder.CreateIndex(
                name: "ux_order_returns_item_unit",
                table: "order_returns",
                columns: new[] { "order_item_id", "unit_id" },
                unique: true,
                filter: "order_item_id IS NOT NULL AND unit_id IS NOT NULL AND status <> 'Rejected'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ux_order_returns_item_unit",
                table: "order_returns");

            migrationBuilder.CreateIndex(
                name: "ux_order_returns_item_unit",
                table: "order_returns",
                columns: new[] { "order_item_id", "unit_id" },
                unique: true);
        }
    }
}
