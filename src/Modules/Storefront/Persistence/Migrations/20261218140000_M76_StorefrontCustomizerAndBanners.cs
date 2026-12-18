using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Storefront.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M76_StorefrontCustomizerAndBanners : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_store_banners_placement",
                table: "store_banners");

            migrationBuilder.AddColumn<string>(
                name: "mobile_image_storage_key",
                table: "store_banners",
                type: "character varying(300)",
                maxLength: 300,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "focal_x",
                table: "store_banners",
                type: "integer",
                nullable: false,
                defaultValue: 50);

            migrationBuilder.AddColumn<int>(
                name: "focal_y",
                table: "store_banners",
                type: "integer",
                nullable: false,
                defaultValue: 50);

            migrationBuilder.AddColumn<int>(
                name: "mobile_focal_x",
                table: "store_banners",
                type: "integer",
                nullable: false,
                defaultValue: 50);

            migrationBuilder.AddColumn<int>(
                name: "mobile_focal_y",
                table: "store_banners",
                type: "integer",
                nullable: false,
                defaultValue: 50);

            migrationBuilder.AddColumn<string>(
                name: "display_mode",
                table: "store_banners",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "cover");

            migrationBuilder.AddColumn<string>(
                name: "overlay_strength",
                table: "store_banners",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "auto");

            migrationBuilder.AddCheckConstraint(
                name: "ck_store_banners_placement",
                table: "store_banners",
                sql: "placement IN ('hero','strip','side','section')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_store_banners_display_mode",
                table: "store_banners",
                sql: "display_mode IN ('cover','contain')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_store_banners_overlay_strength",
                table: "store_banners",
                sql: "overlay_strength IN ('none','auto','strong')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_store_banners_focal",
                table: "store_banners",
                sql: "focal_x BETWEEN 0 AND 100 AND focal_y BETWEEN 0 AND 100 AND mobile_focal_x BETWEEN 0 AND 100 AND mobile_focal_y BETWEEN 0 AND 100");

            migrationBuilder.CreateTable(
                name: "storefront_layout_state",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false),
                    published_json = table.Column<string>(type: "jsonb", nullable: false),
                    draft_json = table.Column<string>(type: "jsonb", nullable: true),
                    published_version = table.Column<int>(type: "integer", nullable: false, defaultValue: 1),
                    published_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    published_by_user_id = table.Column<Guid>(type: "uuid", nullable: true),
                    draft_updated_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    draft_updated_by_user_id = table.Column<Guid>(type: "uuid", nullable: true),
                    row_version = table.Column<long>(type: "bigint", nullable: false, defaultValue: 1L)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_storefront_layout_state", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "storefront_layout_revisions",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    version_number = table.Column<int>(type: "integer", nullable: false),
                    config_json = table.Column<string>(type: "jsonb", nullable: false),
                    note = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    published_by_user_id = table.Column<Guid>(type: "uuid", nullable: true),
                    published_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_storefront_layout_revisions", x => x.id);
                });

            migrationBuilder.CreateIndex(
                name: "ux_storefront_layout_revisions_version",
                table: "storefront_layout_revisions",
                column: "version_number",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "storefront_layout_revisions");
            migrationBuilder.DropTable(name: "storefront_layout_state");
            migrationBuilder.DropCheckConstraint(name: "ck_store_banners_focal", table: "store_banners");
            migrationBuilder.DropCheckConstraint(name: "ck_store_banners_overlay_strength", table: "store_banners");
            migrationBuilder.DropCheckConstraint(name: "ck_store_banners_display_mode", table: "store_banners");
            migrationBuilder.DropCheckConstraint(name: "ck_store_banners_placement", table: "store_banners");
            migrationBuilder.DropColumn(name: "overlay_strength", table: "store_banners");
            migrationBuilder.DropColumn(name: "display_mode", table: "store_banners");
            migrationBuilder.DropColumn(name: "mobile_focal_y", table: "store_banners");
            migrationBuilder.DropColumn(name: "mobile_focal_x", table: "store_banners");
            migrationBuilder.DropColumn(name: "focal_y", table: "store_banners");
            migrationBuilder.DropColumn(name: "focal_x", table: "store_banners");
            migrationBuilder.DropColumn(name: "mobile_image_storage_key", table: "store_banners");
            migrationBuilder.AddCheckConstraint(
                name: "ck_store_banners_placement",
                table: "store_banners",
                sql: "placement IN ('hero','strip')");
        }
    }
}
