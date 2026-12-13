using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M68_ComprehensiveReturns : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<Guid>(
                name: "order_id",
                table: "order_returns",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<Guid>(
                name: "order_item_id",
                table: "order_returns",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<Guid>(
                name: "unit_id",
                table: "order_returns",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AddColumn<string>(
                name: "category",
                table: "order_returns",
                type: "character varying(24)",
                maxLength: 24,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "is_manual",
                table: "order_returns",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "item_code",
                table: "order_returns",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "item_name",
                table: "order_returns",
                type: "character varying(255)",
                maxLength: 255,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "customer_name",
                table: "order_returns",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "customer_phone",
                table: "order_returns",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_order_returns_category",
                table: "order_returns",
                column: "category");

            migrationBuilder.CreateTable(
                name: "supplier_returns",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    seller_id = table.Column<Guid>(type: "uuid", nullable: false),
                    seller_name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    purchase_id = table.Column<Guid>(type: "uuid", nullable: true),
                    purchase_code = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true),
                    unit_id = table.Column<Guid>(type: "uuid", nullable: true),
                    item_code = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    item_name = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    serial_number = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: true),
                    category = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    settlement = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    refund_amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    refund_account_id = table.Column<Guid>(type: "uuid", nullable: true),
                    reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    notes = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    created_by_user_account_id = table.Column<Guid>(type: "uuid", nullable: false),
                    created_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_supplier_returns", x => x.id);
                    table.CheckConstraint("ck_supplier_returns_refund", "refund_amount >= 0");
                });

            migrationBuilder.CreateIndex(
                name: "ix_supplier_returns_seller",
                table: "supplier_returns",
                column: "seller_id");

            migrationBuilder.CreateIndex(
                name: "ix_supplier_returns_purchase",
                table: "supplier_returns",
                column: "purchase_id");

            migrationBuilder.CreateIndex(
                name: "ix_supplier_returns_category",
                table: "supplier_returns",
                column: "category");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "supplier_returns");
            migrationBuilder.DropIndex(name: "ix_order_returns_category", table: "order_returns");
            migrationBuilder.DropColumn(name: "category", table: "order_returns");
            migrationBuilder.DropColumn(name: "is_manual", table: "order_returns");
            migrationBuilder.DropColumn(name: "item_code", table: "order_returns");
            migrationBuilder.DropColumn(name: "item_name", table: "order_returns");
            migrationBuilder.DropColumn(name: "customer_name", table: "order_returns");
            migrationBuilder.DropColumn(name: "customer_phone", table: "order_returns");
            migrationBuilder.AlterColumn<Guid>(name: "order_id", table: "order_returns", type: "uuid", nullable: false, oldClrType: typeof(Guid), oldType: "uuid", oldNullable: true);
            migrationBuilder.AlterColumn<Guid>(name: "order_item_id", table: "order_returns", type: "uuid", nullable: false, oldClrType: typeof(Guid), oldType: "uuid", oldNullable: true);
            migrationBuilder.AlterColumn<Guid>(name: "unit_id", table: "order_returns", type: "uuid", nullable: false, oldClrType: typeof(Guid), oldType: "uuid", oldNullable: true);
        }
    }
}
