using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Purchasing.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M60_SupplierCredits : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_purchases_money",
                table: "purchases");

            migrationBuilder.AddColumn<decimal>(
                name: "credit_applied_amount",
                table: "purchases",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddCheckConstraint(
                name: "ck_purchases_money",
                table: "purchases",
                sql: "total >= 0 AND received_total >= 0 AND return_deducted_amount >= 0 AND credit_applied_amount >= 0 AND paid_amount >= 0 AND trade_in_value >= 0 AND remaining >= 0");

            migrationBuilder.CreateTable(
                name: "supplier_credit_entries",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    seller_id = table.Column<Guid>(type: "uuid", nullable: false),
                    entry_type = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    source_supplier_return_id = table.Column<Guid>(type: "uuid", nullable: true),
                    purchase_id = table.Column<Guid>(type: "uuid", nullable: true),
                    idempotency_key = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: true),
                    reference = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    actor_user_account_id = table.Column<Guid>(type: "uuid", nullable: false),
                    created_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_supplier_credit_entries", x => x.id);
                    table.CheckConstraint("ck_supplier_credit_entries_amount", "amount <> 0");
                    table.CheckConstraint("ck_supplier_credit_entries_type", "entry_type IN ('Issued','Applied','Reversed')");
                    table.ForeignKey(
                        name: "FK_supplier_credit_entries_purchases_purchase_id",
                        column: x => x.purchase_id,
                        principalTable: "purchases",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_supplier_credit_entries_sellers_seller_id",
                        column: x => x.seller_id,
                        principalTable: "sellers",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_supplier_credit_entries_purchase",
                table: "supplier_credit_entries",
                column: "purchase_id");

            migrationBuilder.CreateIndex(
                name: "ix_supplier_credit_entries_seller",
                table: "supplier_credit_entries",
                column: "seller_id");

            migrationBuilder.CreateIndex(
                name: "ux_supplier_credit_entries_return_issued",
                table: "supplier_credit_entries",
                column: "source_supplier_return_id",
                unique: true,
                filter: "entry_type = 'Issued' AND source_supplier_return_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ux_supplier_credit_entries_seller_idempotency",
                table: "supplier_credit_entries",
                columns: new[] { "seller_id", "idempotency_key" },
                unique: true,
                filter: "idempotency_key IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "supplier_credit_entries");

            migrationBuilder.DropCheckConstraint(
                name: "ck_purchases_money",
                table: "purchases");

            migrationBuilder.DropColumn(
                name: "credit_applied_amount",
                table: "purchases");

            migrationBuilder.AddCheckConstraint(
                name: "ck_purchases_money",
                table: "purchases",
                sql: "total >= 0 AND received_total >= 0 AND return_deducted_amount >= 0 AND paid_amount >= 0 AND trade_in_value >= 0 AND remaining >= 0");
        }
    }
}
