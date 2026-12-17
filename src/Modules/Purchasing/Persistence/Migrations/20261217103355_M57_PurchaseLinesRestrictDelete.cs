using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Purchasing.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M57_PurchaseLinesRestrictDelete : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_purchase_lines_purchases_purchase_id",
                table: "purchase_lines");

            migrationBuilder.AddForeignKey(
                name: "FK_purchase_lines_purchases_purchase_id",
                table: "purchase_lines",
                column: "purchase_id",
                principalTable: "purchases",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_purchase_lines_purchases_purchase_id",
                table: "purchase_lines");

            migrationBuilder.AddForeignKey(
                name: "FK_purchase_lines_purchases_purchase_id",
                table: "purchase_lines",
                column: "purchase_id",
                principalTable: "purchases",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);
        }
    }
}
