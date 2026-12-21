using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M78_MultiBatchPurchaseReceipts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ux_purchase_receipts_draft",
                table: "purchase_receipts");

            migrationBuilder.AddColumn<int>(
                name: "batch_number",
                table: "purchase_receipts",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<string>(
                name: "idempotency_key",
                table: "purchase_receipts",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_purchase_receipts_batch",
                table: "purchase_receipts",
                sql: "batch_number >= 1");

            migrationBuilder.CreateIndex(
                name: "ix_purchase_receipts_purchase",
                table: "purchase_receipts",
                column: "purchase_draft_id");

            migrationBuilder.CreateIndex(
                name: "ux_purchase_receipts_purchase_idempotency",
                table: "purchase_receipts",
                columns: new[] { "purchase_draft_id", "idempotency_key" },
                unique: true,
                filter: "idempotency_key IS NOT NULL");

            migrationBuilder.AddColumn<Guid>(
                name: "purchase_line_id",
                table: "inventory_units",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_inventory_units_purchase_line",
                table: "inventory_units",
                column: "purchase_line_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_inventory_units_purchase_line",
                table: "inventory_units");

            migrationBuilder.DropColumn(
                name: "purchase_line_id",
                table: "inventory_units");

            migrationBuilder.DropIndex(
                name: "ux_purchase_receipts_purchase_idempotency",
                table: "purchase_receipts");

            migrationBuilder.DropIndex(
                name: "ix_purchase_receipts_purchase",
                table: "purchase_receipts");

            migrationBuilder.DropCheckConstraint(
                name: "ck_purchase_receipts_batch",
                table: "purchase_receipts");

            migrationBuilder.DropColumn(
                name: "batch_number",
                table: "purchase_receipts");

            migrationBuilder.DropColumn(
                name: "idempotency_key",
                table: "purchase_receipts");

            migrationBuilder.CreateIndex(
                name: "ux_purchase_receipts_draft",
                table: "purchase_receipts",
                column: "purchase_draft_id",
                unique: true);
        }
    }
}
