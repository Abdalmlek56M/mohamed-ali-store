using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Purchasing.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M58_PurchaseBillPostingAndPayments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_purchases_method",
                table: "purchases");

            migrationBuilder.AlterColumn<string>(
                name: "payment_method",
                table: "purchases",
                type: "character varying(24)",
                maxLength: 24,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(16)",
                oldMaxLength: 16);

            migrationBuilder.AddColumn<Guid>(
                name: "money_account_id",
                table: "purchases",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "is_bill_posted",
                table: "purchases",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "bill_posted_at_utc",
                table: "purchases",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "bill_posted_by_user_account_id",
                table: "purchases",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_purchases_method",
                table: "purchases",
                sql: "payment_method IN ('Cash','InstaPay','Wallet','BankTransfer','TradeIn','CashAndTradeIn')");

            migrationBuilder.Sql("""
                UPDATE purchases
                SET is_bill_posted = TRUE,
                    bill_posted_at_utc = COALESCE(received_at_utc, updated_at_utc),
                    bill_posted_by_user_account_id = created_by_user_account_id
                WHERE status = 'Received';
                """);

            migrationBuilder.CreateTable(
                name: "purchase_payments",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    purchase_id = table.Column<Guid>(type: "uuid", nullable: false),
                    seller_id = table.Column<Guid>(type: "uuid", nullable: false),
                    method = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    money_account_id = table.Column<Guid>(type: "uuid", nullable: true),
                    amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    occurred_on = table.Column<DateOnly>(type: "date", nullable: false),
                    paid_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    actor_user_account_id = table.Column<Guid>(type: "uuid", nullable: false),
                    is_advance = table.Column<bool>(type: "boolean", nullable: false),
                    idempotency_key = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: true),
                    reference = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_purchase_payments", x => x.id);
                    table.CheckConstraint("ck_purchase_payments_amount", "amount > 0");
                    table.CheckConstraint("ck_purchase_payments_method", "method IN ('Cash','InstaPay','Wallet','BankTransfer','CreditApplied')");
                    table.ForeignKey(
                        name: "FK_purchase_payments_purchases_purchase_id",
                        column: x => x.purchase_id,
                        principalTable: "purchases",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_purchase_payments_purchase",
                table: "purchase_payments",
                column: "purchase_id");

            migrationBuilder.CreateIndex(
                name: "ix_purchase_payments_seller",
                table: "purchase_payments",
                column: "seller_id");

            migrationBuilder.CreateIndex(
                name: "ux_purchase_payments_purchase_idempotency",
                table: "purchase_payments",
                columns: new[] { "purchase_id", "idempotency_key" },
                unique: true,
                filter: "idempotency_key IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "purchase_payments");

            migrationBuilder.DropCheckConstraint(
                name: "ck_purchases_method",
                table: "purchases");

            migrationBuilder.DropColumn(
                name: "money_account_id",
                table: "purchases");

            migrationBuilder.DropColumn(
                name: "is_bill_posted",
                table: "purchases");

            migrationBuilder.DropColumn(
                name: "bill_posted_at_utc",
                table: "purchases");

            migrationBuilder.DropColumn(
                name: "bill_posted_by_user_account_id",
                table: "purchases");

            migrationBuilder.AlterColumn<string>(
                name: "payment_method",
                table: "purchases",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(24)",
                oldMaxLength: 24);

            migrationBuilder.AddCheckConstraint(
                name: "ck_purchases_method",
                table: "purchases",
                sql: "payment_method IN ('Cash','InstaPay','Wallet','TradeIn','CashAndTradeIn')");
        }
    }
}
