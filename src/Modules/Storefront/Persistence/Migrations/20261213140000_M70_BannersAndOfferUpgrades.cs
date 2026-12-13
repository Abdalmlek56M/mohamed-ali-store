using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Storefront.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M70_BannersAndOfferUpgrades : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "item_kind",
                table: "offer_items",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "Product");

            migrationBuilder.AddColumn<string>(
                name: "discount_type",
                table: "offer_items",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "FixedPrice");

            migrationBuilder.AddColumn<decimal>(
                name: "discount_value",
                table: "offer_items",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddCheckConstraint(
                name: "ck_offer_items_kind",
                table: "offer_items",
                sql: "item_kind IN ('Product','StockItem','Assembly')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_offer_items_discount_type",
                table: "offer_items",
                sql: "discount_type IN ('FixedPrice','FixedAmount','Percent')");

            migrationBuilder.CreateTable(
                name: "store_banners",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    title_ar = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    title_en = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    subtitle_ar = table.Column<string>(type: "character varying(400)", maxLength: 400, nullable: true),
                    subtitle_en = table.Column<string>(type: "character varying(400)", maxLength: 400, nullable: true),
                    cta_label_ar = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true),
                    cta_label_en = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true),
                    image_storage_key = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    link_type = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, defaultValue: "none"),
                    link_target = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    tone = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, defaultValue: "navy"),
                    placement = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, defaultValue: "hero"),
                    sort_order = table.Column<int>(type: "integer", nullable: false, defaultValue: 0),
                    is_active = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                    starts_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    ends_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    row_version = table.Column<long>(type: "bigint", nullable: false, defaultValue: 1L)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_store_banners", x => x.id);
                    table.CheckConstraint("ck_store_banners_link_type", "link_type IN ('none','product','category','build','url')");
                    table.CheckConstraint("ck_store_banners_placement", "placement IN ('hero','strip')");
                    table.CheckConstraint("ck_store_banners_tone", "tone IN ('navy','brand','light')");
                    table.CheckConstraint("ck_store_banners_window", "starts_at_utc IS NULL OR ends_at_utc IS NULL OR ends_at_utc > starts_at_utc");
                });

            migrationBuilder.CreateIndex(
                name: "ix_store_banners_active_placement",
                table: "store_banners",
                columns: new[] { "is_active", "placement", "sort_order" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "store_banners");
            migrationBuilder.DropCheckConstraint(name: "ck_offer_items_discount_type", table: "offer_items");
            migrationBuilder.DropCheckConstraint(name: "ck_offer_items_kind", table: "offer_items");
            migrationBuilder.DropColumn(name: "discount_value", table: "offer_items");
            migrationBuilder.DropColumn(name: "discount_type", table: "offer_items");
            migrationBuilder.DropColumn(name: "item_kind", table: "offer_items");
        }
    }
}
