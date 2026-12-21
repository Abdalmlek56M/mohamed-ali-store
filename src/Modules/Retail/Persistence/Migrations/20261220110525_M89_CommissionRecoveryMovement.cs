using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M89_CommissionRecoveryMovement : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "commission_reversal_id",
                table: "money_movements",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_money_commission_reversal",
                table: "money_movements",
                column: "commission_reversal_id",
                filter: "commission_reversal_id IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "ck_money_commission_recovery",
                table: "money_movements",
                sql: "(source = 'CommissionRecovery' AND commission_reversal_id IS NOT NULL AND amount > 0) OR (source <> 'CommissionRecovery' AND commission_reversal_id IS NULL)");

            migrationBuilder.AddForeignKey(
                name: "FK_money_movements_commission_ledger_entries_commission_revers~",
                table: "money_movements",
                column: "commission_reversal_id",
                principalTable: "commission_ledger_entries",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_money_movements_commission_ledger_entries_commission_revers~",
                table: "money_movements");

            migrationBuilder.DropIndex(
                name: "ix_money_commission_reversal",
                table: "money_movements");

            migrationBuilder.DropCheckConstraint(
                name: "ck_money_commission_recovery",
                table: "money_movements");

            migrationBuilder.DropColumn(
                name: "commission_reversal_id",
                table: "money_movements");
        }
    }
}
