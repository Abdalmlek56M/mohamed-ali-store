using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M79_PartnerReturnSettlementsAndCommissions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "partner_return_settlements",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    supplier_return_id = table.Column<Guid>(type: "uuid", nullable: false),
                    partner_id = table.Column<Guid>(type: "uuid", nullable: false),
                    unit_id = table.Column<Guid>(type: "uuid", nullable: false),
                    acquisition_cost = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    recovered_amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    variance_amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    settlement_type = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    cash_collected = table.Column<bool>(type: "boolean", nullable: false),
                    loss_sharing_enabled = table.Column<bool>(type: "boolean", nullable: false),
                    partner_debt_created = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    prior_sale_earning_reversed = table.Column<bool>(type: "boolean", nullable: false),
                    outcome_status = table.Column<string>(type: "character varying(48)", maxLength: 48, nullable: false),
                    requires_owner_decision = table.Column<bool>(type: "boolean", nullable: false),
                    note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    actor_user_account_id = table.Column<Guid>(type: "uuid", nullable: false),
                    created_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_partner_return_settlements", x => x.id);
                    table.CheckConstraint("ck_partner_return_settlements_amounts",
                        "acquisition_cost >= 0 AND recovered_amount >= 0 AND partner_debt_created >= 0");
                    table.CheckConstraint("ck_partner_return_settlements_outcome",
                        "outcome_status IN ('PendingCreditRealization','FinancingReversedPendingPayoutTiming','LossWithoutAgreementNoPartnerDebt','LossPendingOwnerSplitDecision')");
                    table.ForeignKey(
                        name: "FK_partner_return_settlements_partners_partner_id",
                        column: x => x.partner_id,
                        principalTable: "partners",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_partner_return_settlements_supplier_returns_supplier_return_id",
                        column: x => x.supplier_return_id,
                        principalTable: "supplier_returns",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "commission_beneficiaries",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    name = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    phone = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true),
                    user_account_id = table.Column<Guid>(type: "uuid", nullable: true),
                    is_active = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                    notes = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    created_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    row_version = table.Column<long>(type: "bigint", nullable: false, defaultValue: 1L)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_commission_beneficiaries", x => x.id);
                    table.CheckConstraint("ck_commission_beneficiaries_kind", "kind IN ('Employee','Broker')");
                });

            migrationBuilder.CreateTable(
                name: "item_commission_agreements",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    beneficiary_id = table.Column<Guid>(type: "uuid", nullable: false),
                    purchase_id = table.Column<Guid>(type: "uuid", nullable: true),
                    purchase_line_id = table.Column<Guid>(type: "uuid", nullable: true),
                    unit_id = table.Column<Guid>(type: "uuid", nullable: true),
                    basis = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    rate_percent = table.Column<decimal>(type: "numeric(5,2)", precision: 5, scale: 2, nullable: true),
                    fixed_amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: true),
                    status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    notes = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    created_by_user_account_id = table.Column<Guid>(type: "uuid", nullable: false),
                    created_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    cancelled_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    cancelled_by_user_account_id = table.Column<Guid>(type: "uuid", nullable: true),
                    row_version = table.Column<long>(type: "bigint", nullable: false, defaultValue: 1L)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_item_commission_agreements", x => x.id);
                    table.CheckConstraint("ck_item_commission_agreements_basis",
                        "basis IN ('PurchaseNetPercent','PurchaseProfitPercent','SaleFixedAmount','SaleNetPercent')");
                    table.CheckConstraint("ck_item_commission_agreements_status", "status IN ('Active','Cancelled')");
                    table.CheckConstraint("ck_item_commission_agreements_target", "purchase_line_id IS NOT NULL OR unit_id IS NOT NULL");
                    table.CheckConstraint("ck_item_commission_agreements_terms",
                        "(basis = 'SaleFixedAmount' AND fixed_amount > 0 AND rate_percent IS NULL) OR (basis <> 'SaleFixedAmount' AND rate_percent > 0 AND rate_percent <= 100 AND fixed_amount IS NULL)");
                    table.ForeignKey(
                        name: "FK_item_commission_agreements_commission_beneficiaries_beneficiary_id",
                        column: x => x.beneficiary_id,
                        principalTable: "commission_beneficiaries",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "commission_ledger_entries",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    agreement_id = table.Column<Guid>(type: "uuid", nullable: false),
                    beneficiary_id = table.Column<Guid>(type: "uuid", nullable: false),
                    unit_id = table.Column<Guid>(type: "uuid", nullable: true),
                    purchase_id = table.Column<Guid>(type: "uuid", nullable: true),
                    purchase_line_id = table.Column<Guid>(type: "uuid", nullable: true),
                    order_id = table.Column<Guid>(type: "uuid", nullable: true),
                    basis = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    basis_amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    rate_percent = table.Column<decimal>(type: "numeric(5,2)", precision: 5, scale: 2, nullable: true),
                    fixed_amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: true),
                    amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    paid_amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    entry_type = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    status = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    source_event_type = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    source_event_id = table.Column<Guid>(type: "uuid", nullable: false),
                    reversed_entry_id = table.Column<Guid>(type: "uuid", nullable: true),
                    note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    actor_user_account_id = table.Column<Guid>(type: "uuid", nullable: false),
                    created_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_commission_ledger_entries", x => x.id);
                    table.CheckConstraint("ck_commission_ledger_basis",
                        "basis IN ('PurchaseNetPercent','PurchaseProfitPercent','SaleFixedAmount','SaleNetPercent')");
                    table.CheckConstraint("ck_commission_ledger_paid", "paid_amount >= 0");
                    table.CheckConstraint("ck_commission_ledger_source",
                        "source_event_type IN ('PurchaseReceipt','SupplierReturn','OrderCompleted','CustomerReturn')");
                    table.CheckConstraint("ck_commission_ledger_status",
                        "status IN ('Accrued','Paid','Reversed','ReversedAfterPayoutReview')");
                    table.CheckConstraint("ck_commission_ledger_type", "entry_type IN ('Accrual','Reversal')");
                    table.ForeignKey(
                        name: "FK_commission_ledger_entries_commission_beneficiaries_beneficiary_id",
                        column: x => x.beneficiary_id,
                        principalTable: "commission_beneficiaries",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_commission_ledger_entries_item_commission_agreements_agreement_id",
                        column: x => x.agreement_id,
                        principalTable: "item_commission_agreements",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "commission_payouts",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    beneficiary_id = table.Column<Guid>(type: "uuid", nullable: false),
                    amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    method = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    money_account_id = table.Column<Guid>(type: "uuid", nullable: false),
                    occurred_on = table.Column<DateOnly>(type: "date", nullable: false),
                    idempotency_key = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: true),
                    reference = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    actor_user_account_id = table.Column<Guid>(type: "uuid", nullable: false),
                    created_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_commission_payouts", x => x.id);
                    table.CheckConstraint("ck_commission_payouts_amount", "amount > 0");
                    table.CheckConstraint("ck_commission_payouts_method", "method IN ('Cash','InstaPay','Wallet','BankTransfer')");
                    table.ForeignKey(
                        name: "FK_commission_payouts_commission_beneficiaries_beneficiary_id",
                        column: x => x.beneficiary_id,
                        principalTable: "commission_beneficiaries",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_commission_payouts_money_accounts_money_account_id",
                        column: x => x.money_account_id,
                        principalTable: "money_accounts",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_partner_return_settlements_partner",
                table: "partner_return_settlements",
                column: "partner_id");

            migrationBuilder.CreateIndex(
                name: "ix_partner_return_settlements_unit",
                table: "partner_return_settlements",
                column: "unit_id");

            migrationBuilder.CreateIndex(
                name: "ux_partner_return_settlements_return",
                table: "partner_return_settlements",
                column: "supplier_return_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_commission_beneficiaries_name",
                table: "commission_beneficiaries",
                column: "name");

            migrationBuilder.CreateIndex(
                name: "ix_commission_beneficiaries_user",
                table: "commission_beneficiaries",
                column: "user_account_id",
                filter: "user_account_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_item_commission_agreements_beneficiary",
                table: "item_commission_agreements",
                column: "beneficiary_id");

            migrationBuilder.CreateIndex(
                name: "ix_item_commission_agreements_line",
                table: "item_commission_agreements",
                column: "purchase_line_id");

            migrationBuilder.CreateIndex(
                name: "ix_item_commission_agreements_purchase",
                table: "item_commission_agreements",
                column: "purchase_id");

            migrationBuilder.CreateIndex(
                name: "ix_item_commission_agreements_unit",
                table: "item_commission_agreements",
                column: "unit_id");

            migrationBuilder.CreateIndex(
                name: "ix_commission_ledger_agreement",
                table: "commission_ledger_entries",
                column: "agreement_id");

            migrationBuilder.CreateIndex(
                name: "ix_commission_ledger_beneficiary",
                table: "commission_ledger_entries",
                column: "beneficiary_id");

            migrationBuilder.CreateIndex(
                name: "ix_commission_ledger_source",
                table: "commission_ledger_entries",
                column: "source_event_id");

            migrationBuilder.CreateIndex(
                name: "ix_commission_ledger_unit",
                table: "commission_ledger_entries",
                column: "unit_id");

            migrationBuilder.CreateIndex(
                name: "ux_commission_ledger_idempotency",
                table: "commission_ledger_entries",
                columns: new[] { "agreement_id", "unit_id", "entry_type", "source_event_id" },
                unique: true,
                filter: "unit_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_commission_payouts_account",
                table: "commission_payouts",
                column: "money_account_id");

            migrationBuilder.CreateIndex(
                name: "ix_commission_payouts_beneficiary",
                table: "commission_payouts",
                column: "beneficiary_id");

            migrationBuilder.CreateIndex(
                name: "ux_commission_payouts_beneficiary_idempotency",
                table: "commission_payouts",
                columns: new[] { "beneficiary_id", "idempotency_key" },
                unique: true,
                filter: "idempotency_key IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "commission_payouts");

            migrationBuilder.DropTable(
                name: "commission_ledger_entries");

            migrationBuilder.DropTable(
                name: "item_commission_agreements");

            migrationBuilder.DropTable(
                name: "commission_beneficiaries");

            migrationBuilder.DropTable(
                name: "partner_return_settlements");
        }
    }
}
