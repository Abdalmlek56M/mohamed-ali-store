using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M80_CommissionHardeningAndPhase03Indexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "idempotency_key",
                table: "commission_beneficiaries",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "idempotency_key",
                table: "item_commission_agreements",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "cancel_idempotency_key",
                table: "item_commission_agreements",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "reversed_paid_amount",
                table: "commission_ledger_entries",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            // Backfill legacy M79 ReversedAfterPayoutReview reversals with the exact previously disbursed portion of their original accrual.
            migrationBuilder.Sql("""
                UPDATE commission_ledger_entries r
                SET reversed_paid_amount = LEAST(ABS(r.amount), GREATEST(0, COALESCE(orig.paid_amount, ABS(r.amount))))
                FROM commission_ledger_entries orig
                WHERE r.entry_type = 'Reversal'
                  AND r.status = 'ReversedAfterPayoutReview'
                  AND r.reversed_entry_id = orig.id;

                UPDATE commission_ledger_entries
                SET reversed_paid_amount = ABS(amount)
                WHERE entry_type = 'Reversal'
                  AND status = 'ReversedAfterPayoutReview'
                  AND reversed_entry_id IS NULL
                  AND reversed_paid_amount = 0;
                """);

            migrationBuilder.AddCheckConstraint(
                name: "ck_commission_ledger_reversed_paid",
                table: "commission_ledger_entries",
                sql: "reversed_paid_amount >= 0");

            migrationBuilder.CreateIndex(
                name: "ux_commission_beneficiaries_idempotency",
                table: "commission_beneficiaries",
                column: "idempotency_key",
                unique: true,
                filter: "idempotency_key IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ux_item_commission_agreements_idempotency",
                table: "item_commission_agreements",
                column: "idempotency_key",
                unique: true,
                filter: "idempotency_key IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_item_commission_agreements_beneficiary_created",
                table: "item_commission_agreements",
                columns: new[] { "beneficiary_id", "created_at_utc", "id" });

            migrationBuilder.CreateIndex(
                name: "ix_item_commission_agreements_purchase_status",
                table: "item_commission_agreements",
                columns: new[] { "purchase_id", "status" });

            migrationBuilder.CreateIndex(
                name: "ix_commission_ledger_beneficiary_created",
                table: "commission_ledger_entries",
                columns: new[] { "beneficiary_id", "created_at_utc", "id" });

            migrationBuilder.CreateIndex(
                name: "ix_commission_ledger_beneficiary_payable",
                table: "commission_ledger_entries",
                columns: new[] { "beneficiary_id", "created_at_utc", "id" },
                filter: "entry_type = 'Accrual' AND status = 'Accrued'");

            migrationBuilder.CreateIndex(
                name: "ix_commission_payouts_beneficiary_occurred",
                table: "commission_payouts",
                columns: new[] { "beneficiary_id", "occurred_on", "created_at_utc", "id" });

            migrationBuilder.CreateIndex(
                name: "ix_inventory_units_receipt",
                table: "inventory_units",
                column: "receipt_id",
                filter: "receipt_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_supplier_returns_created",
                table: "supplier_returns",
                columns: new[] { "created_at_utc", "id" });

            migrationBuilder.CreateIndex(
                name: "ix_supplier_returns_seller_created",
                table: "supplier_returns",
                columns: new[] { "seller_id", "created_at_utc", "id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_supplier_returns_seller_created",
                table: "supplier_returns");

            migrationBuilder.DropIndex(
                name: "ix_supplier_returns_created",
                table: "supplier_returns");

            migrationBuilder.DropIndex(
                name: "ix_inventory_units_receipt",
                table: "inventory_units");

            migrationBuilder.DropIndex(
                name: "ix_commission_payouts_beneficiary_occurred",
                table: "commission_payouts");

            migrationBuilder.DropIndex(
                name: "ix_commission_ledger_beneficiary_payable",
                table: "commission_ledger_entries");

            migrationBuilder.DropIndex(
                name: "ix_commission_ledger_beneficiary_created",
                table: "commission_ledger_entries");

            migrationBuilder.DropIndex(
                name: "ix_item_commission_agreements_purchase_status",
                table: "item_commission_agreements");

            migrationBuilder.DropIndex(
                name: "ix_item_commission_agreements_beneficiary_created",
                table: "item_commission_agreements");

            migrationBuilder.DropIndex(
                name: "ux_item_commission_agreements_idempotency",
                table: "item_commission_agreements");

            migrationBuilder.DropIndex(
                name: "ux_commission_beneficiaries_idempotency",
                table: "commission_beneficiaries");

            migrationBuilder.DropCheckConstraint(
                name: "ck_commission_ledger_reversed_paid",
                table: "commission_ledger_entries");

            migrationBuilder.DropColumn(
                name: "reversed_paid_amount",
                table: "commission_ledger_entries");

            migrationBuilder.DropColumn(
                name: "cancel_idempotency_key",
                table: "item_commission_agreements");

            migrationBuilder.DropColumn(
                name: "idempotency_key",
                table: "item_commission_agreements");

            migrationBuilder.DropColumn(
                name: "idempotency_key",
                table: "commission_beneficiaries");
        }
    }
}
