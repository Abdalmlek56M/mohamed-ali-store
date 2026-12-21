using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Storefront.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M77_OfferBelowCostApprovals : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "below_cost_approved",
                table: "offers",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<Guid>(
                name: "below_cost_approved_by_user_account_id",
                table: "offers",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "below_cost_approved_at_utc",
                table: "offers",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "below_cost_approval_reason",
                table: "offers",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "below_cost_scope_ends_at_utc",
                table: "offers",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "below_cost_scope_hash",
                table: "offers",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_offers_below_cost_approval",
                table: "offers",
                sql: "(NOT below_cost_approved AND below_cost_approved_by_user_account_id IS NULL AND below_cost_approved_at_utc IS NULL AND below_cost_approval_reason IS NULL AND below_cost_scope_ends_at_utc IS NULL AND below_cost_scope_hash IS NULL) OR (below_cost_approved AND below_cost_approved_by_user_account_id IS NOT NULL AND below_cost_approved_at_utc IS NOT NULL AND below_cost_approval_reason IS NOT NULL AND below_cost_scope_ends_at_utc IS NOT NULL AND below_cost_scope_hash IS NOT NULL)");

            migrationBuilder.AddColumn<bool>(
                name: "allow_below_cost",
                table: "offer_items",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<decimal>(
                name: "approved_min_offer_price",
                table: "offer_items",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "approved_unit_cost_snapshot",
                table: "offer_items",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "approved_loss_per_unit_snapshot",
                table: "offer_items",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "approved_available_units_snapshot",
                table: "offer_items",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "approved_unit_ids",
                table: "offer_items",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_offer_items_below_cost_scope",
                table: "offer_items",
                sql: "(NOT allow_below_cost AND approved_min_offer_price IS NULL AND approved_unit_ids IS NULL) OR (allow_below_cost AND approved_min_offer_price IS NOT NULL AND approved_min_offer_price > 0)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_offer_items_below_cost_scope",
                table: "offer_items");

            migrationBuilder.DropColumn(
                name: "approved_unit_ids",
                table: "offer_items");

            migrationBuilder.DropColumn(
                name: "approved_available_units_snapshot",
                table: "offer_items");

            migrationBuilder.DropColumn(
                name: "approved_loss_per_unit_snapshot",
                table: "offer_items");

            migrationBuilder.DropColumn(
                name: "approved_unit_cost_snapshot",
                table: "offer_items");

            migrationBuilder.DropColumn(
                name: "approved_min_offer_price",
                table: "offer_items");

            migrationBuilder.DropColumn(
                name: "allow_below_cost",
                table: "offer_items");

            migrationBuilder.DropCheckConstraint(
                name: "ck_offers_below_cost_approval",
                table: "offers");

            migrationBuilder.DropColumn(
                name: "below_cost_scope_hash",
                table: "offers");

            migrationBuilder.DropColumn(
                name: "below_cost_scope_ends_at_utc",
                table: "offers");

            migrationBuilder.DropColumn(
                name: "below_cost_approval_reason",
                table: "offers");

            migrationBuilder.DropColumn(
                name: "below_cost_approved_at_utc",
                table: "offers");

            migrationBuilder.DropColumn(
                name: "below_cost_approved_by_user_account_id",
                table: "offers");

            migrationBuilder.DropColumn(
                name: "below_cost_approved",
                table: "offers");
        }
    }
}
