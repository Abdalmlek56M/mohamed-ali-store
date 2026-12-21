using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M82_OrderItemOfferSnapshots : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "offer_applied_at_utc",
                table: "order_items",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "offer_discount_amount",
                table: "order_items",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "offer_id",
                table: "order_items",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "offer_title_ar_snapshot",
                table: "order_items",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "offer_title_en_snapshot",
                table: "order_items",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "offer_unit_price",
                table: "order_items",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "original_unit_price",
                table: "order_items",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_order_items_offer_id",
                table: "order_items",
                column: "offer_id",
                filter: "offer_id IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "ck_order_items_offer_snapshot",
                table: "order_items",
                sql: "(offer_unit_price IS NULL AND offer_discount_amount IS NULL AND offer_id IS NULL AND offer_applied_at_utc IS NULL) OR (offer_unit_price IS NOT NULL AND offer_unit_price > 0 AND offer_discount_amount IS NOT NULL AND offer_discount_amount > 0 AND offer_applied_at_utc IS NOT NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_order_items_original_price",
                table: "order_items",
                sql: "original_unit_price IS NULL OR original_unit_price >= 0");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_order_items_offer_snapshot",
                table: "order_items");

            migrationBuilder.DropCheckConstraint(
                name: "ck_order_items_original_price",
                table: "order_items");

            migrationBuilder.DropIndex(
                name: "ix_order_items_offer_id",
                table: "order_items");

            migrationBuilder.DropColumn(
                name: "offer_applied_at_utc",
                table: "order_items");

            migrationBuilder.DropColumn(
                name: "offer_discount_amount",
                table: "order_items");

            migrationBuilder.DropColumn(
                name: "offer_id",
                table: "order_items");

            migrationBuilder.DropColumn(
                name: "offer_title_ar_snapshot",
                table: "order_items");

            migrationBuilder.DropColumn(
                name: "offer_title_en_snapshot",
                table: "order_items");

            migrationBuilder.DropColumn(
                name: "offer_unit_price",
                table: "order_items");

            migrationBuilder.DropColumn(
                name: "original_unit_price",
                table: "order_items");
        }
    }
}
