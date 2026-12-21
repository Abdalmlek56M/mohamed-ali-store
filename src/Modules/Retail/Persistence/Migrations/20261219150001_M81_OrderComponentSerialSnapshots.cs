using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M81_OrderComponentSerialSnapshots : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "missing_serial_reason",
                table: "order_item_components",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "missing_serial_recorded_at_utc",
                table: "order_item_components",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "missing_serial_recorded_by_user_account_id",
                table: "order_item_components",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "serial_number_snapshot",
                table: "order_item_components",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "serial_snapshot_captured_at_utc",
                table: "order_item_components",
                type: "timestamp with time zone",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "missing_serial_reason",
                table: "order_item_components");

            migrationBuilder.DropColumn(
                name: "missing_serial_recorded_at_utc",
                table: "order_item_components");

            migrationBuilder.DropColumn(
                name: "missing_serial_recorded_by_user_account_id",
                table: "order_item_components");

            migrationBuilder.DropColumn(
                name: "serial_number_snapshot",
                table: "order_item_components");

            migrationBuilder.DropColumn(
                name: "serial_snapshot_captured_at_utc",
                table: "order_item_components");
        }
    }
}
