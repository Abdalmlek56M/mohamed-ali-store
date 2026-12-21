using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M88_InvoiceDocumentSnapshots : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "part_snapshot",
                table: "order_item_components",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "part_snapshot_captured_at_utc",
                table: "order_item_components",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "issuer_snapshot",
                table: "invoices",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "issuer_snapshot_captured_at_utc",
                table: "invoices",
                type: "timestamp with time zone",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "part_snapshot",
                table: "order_item_components");

            migrationBuilder.DropColumn(
                name: "part_snapshot_captured_at_utc",
                table: "order_item_components");

            migrationBuilder.DropColumn(
                name: "issuer_snapshot",
                table: "invoices");

            migrationBuilder.DropColumn(
                name: "issuer_snapshot_captured_at_utc",
                table: "invoices");
        }
    }
}
