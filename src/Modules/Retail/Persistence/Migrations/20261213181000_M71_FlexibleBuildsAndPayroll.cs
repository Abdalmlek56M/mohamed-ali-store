using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M71_FlexibleBuildsAndPayroll : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "stock_mode",
                table: "assemblies",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "Reserved");

            migrationBuilder.AddCheckConstraint(
                name: "ck_assemblies_stock_mode",
                table: "assemblies",
                sql: "stock_mode IN ('Reserved','DisplayOnly')");

            migrationBuilder.CreateTable(
                name: "staff_salaries",
                columns: table => new
                {
                    user_account_id = table.Column<Guid>(type: "uuid", nullable: false),
                    job_title = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    base_monthly_salary = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    pay_day_of_month = table.Column<int>(type: "integer", nullable: false, defaultValue: 1),
                    default_money_account_id = table.Column<Guid>(type: "uuid", nullable: true),
                    recurring_expense_id = table.Column<Guid>(type: "uuid", nullable: true),
                    auto_post_monthly = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false),
                    hired_at = table.Column<DateOnly>(type: "date", nullable: true),
                    notes = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    is_active = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                    created_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    row_version = table.Column<long>(type: "bigint", nullable: false, defaultValue: 1L)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_staff_salaries", x => x.user_account_id);
                    table.CheckConstraint("ck_staff_salaries_amount", "base_monthly_salary >= 0");
                    table.CheckConstraint("ck_staff_salaries_day", "pay_day_of_month BETWEEN 1 AND 28");
                });

            migrationBuilder.CreateTable(
                name: "staff_payroll_payments",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    user_account_id = table.Column<Guid>(type: "uuid", nullable: false),
                    payroll_month = table.Column<DateOnly>(type: "date", nullable: false),
                    base_amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    bonus_amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    deduction_amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    net_amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    money_account_id = table.Column<Guid>(type: "uuid", nullable: true),
                    expense_id = table.Column<Guid>(type: "uuid", nullable: false),
                    note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    paid_by_user_account_id = table.Column<Guid>(type: "uuid", nullable: false),
                    paid_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_staff_payroll_payments", x => x.id);
                    table.CheckConstraint("ck_staff_payroll_net", "net_amount > 0");
                });

            migrationBuilder.CreateIndex(
                name: "ix_staff_payroll_user_month",
                table: "staff_payroll_payments",
                columns: new[] { "user_account_id", "payroll_month" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "staff_payroll_payments");
            migrationBuilder.DropTable(name: "staff_salaries");
            migrationBuilder.DropCheckConstraint(name: "ck_assemblies_stock_mode", table: "assemblies");
            migrationBuilder.DropColumn(name: "stock_mode", table: "assemblies");
        }
    }
}
