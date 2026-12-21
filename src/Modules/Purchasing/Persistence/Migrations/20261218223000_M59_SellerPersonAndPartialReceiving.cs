using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Purchasing.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M59_SellerPersonAndPartialReceiving : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // DEC-15: optional Seller <-> Person link columns & filtered unique index
            migrationBuilder.AddColumn<Guid>(
                name: "person_id",
                table: "sellers",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "person_linked_at_utc",
                table: "sellers",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "person_linked_by_user_account_id",
                table: "sellers",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ux_sellers_person",
                table: "sellers",
                column: "person_id",
                unique: true,
                filter: "person_id IS NOT NULL");

            // DEC-12: widen status for PartiallyReceived, add received_total / return_deducted_amount / cancel-remaining audit fields
            migrationBuilder.DropCheckConstraint(
                name: "ck_purchases_status",
                table: "purchases");

            migrationBuilder.DropCheckConstraint(
                name: "ck_purchases_money",
                table: "purchases");

            migrationBuilder.AlterColumn<string>(
                name: "status",
                table: "purchases",
                type: "character varying(24)",
                maxLength: 24,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(16)",
                oldMaxLength: 16);

            migrationBuilder.AddColumn<decimal>(
                name: "received_total",
                table: "purchases",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "return_deducted_amount",
                table: "purchases",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "cancelled_remaining_at_utc",
                table: "purchases",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "cancelled_remaining_by_user_account_id",
                table: "purchases",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_purchases_status",
                table: "purchases",
                sql: "status IN ('Draft','PartiallyReceived','Received','Cancelled')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_purchases_money",
                table: "purchases",
                sql: "total >= 0 AND received_total >= 0 AND return_deducted_amount >= 0 AND paid_amount >= 0 AND trade_in_value >= 0 AND remaining >= 0");

            // Line-level received & cancelled quantities
            migrationBuilder.AddColumn<int>(
                name: "received_quantity",
                table: "purchase_lines",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "cancelled_quantity",
                table: "purchase_lines",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            // Backfill legacy fully-received purchases before adding check constraint
            migrationBuilder.Sql("""
                UPDATE purchases
                SET received_total = total,
                    return_deducted_amount = GREATEST(0, total - paid_amount - trade_in_value - remaining)
                WHERE status = 'Received';

                UPDATE purchase_lines l
                SET received_quantity = l.quantity
                FROM purchases p
                WHERE l.purchase_id = p.id AND p.status = 'Received';
                """);

            migrationBuilder.AddCheckConstraint(
                name: "ck_purchase_lines_received",
                table: "purchase_lines",
                sql: "received_quantity >= 0 AND cancelled_quantity >= 0 AND received_quantity + cancelled_quantity <= quantity");

            // Multi-batch receipt tracking tables
            migrationBuilder.CreateTable(
                name: "purchase_receipt_batches",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    purchase_id = table.Column<Guid>(type: "uuid", nullable: false),
                    batch_number = table.Column<int>(type: "integer", nullable: false),
                    idempotency_key = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: true),
                    received_by_user_account_id = table.Column<Guid>(type: "uuid", nullable: false),
                    received_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    total_quantity = table.Column<int>(type: "integer", nullable: false),
                    batch_total = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    notes = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_purchase_receipt_batches", x => x.id);
                    table.CheckConstraint("ck_purchase_receipt_batches_num", "batch_number >= 1");
                    table.CheckConstraint("ck_purchase_receipt_batches_qty", "total_quantity > 0");
                    table.CheckConstraint("ck_purchase_receipt_batches_total", "batch_total >= 0");
                    table.ForeignKey(
                        name: "FK_purchase_receipt_batches_purchases_purchase_id",
                        column: x => x.purchase_id,
                        principalTable: "purchases",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "purchase_receipt_batch_lines",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    batch_id = table.Column<Guid>(type: "uuid", nullable: false),
                    purchase_line_id = table.Column<Guid>(type: "uuid", nullable: false),
                    quantity = table.Column<int>(type: "integer", nullable: false),
                    unit_cost = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    line_total = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    serial_numbers = table.Column<string>(type: "jsonb", nullable: false, defaultValueSql: "'[]'::jsonb")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_purchase_receipt_batch_lines", x => x.id);
                    table.CheckConstraint("ck_purchase_receipt_batch_lines_money", "unit_cost >= 0 AND line_total >= 0");
                    table.CheckConstraint("ck_purchase_receipt_batch_lines_qty", "quantity > 0");
                    table.ForeignKey(
                        name: "FK_purchase_receipt_batch_lines_purchase_lines_purchase_line_id",
                        column: x => x.purchase_line_id,
                        principalTable: "purchase_lines",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_purchase_receipt_batch_lines_purchase_receipt_batches_batch_id",
                        column: x => x.batch_id,
                        principalTable: "purchase_receipt_batches",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ux_purchase_receipt_batches_idempotency",
                table: "purchase_receipt_batches",
                columns: new[] { "purchase_id", "idempotency_key" },
                unique: true,
                filter: "idempotency_key IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ux_purchase_receipt_batches_number",
                table: "purchase_receipt_batches",
                columns: new[] { "purchase_id", "batch_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_purchase_receipt_batch_lines_batch",
                table: "purchase_receipt_batch_lines",
                column: "batch_id");

            migrationBuilder.CreateIndex(
                name: "ix_purchase_receipt_batch_lines_line",
                table: "purchase_receipt_batch_lines",
                column: "purchase_line_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "purchase_receipt_batch_lines");

            migrationBuilder.DropTable(
                name: "purchase_receipt_batches");

            migrationBuilder.DropCheckConstraint(
                name: "ck_purchase_lines_received",
                table: "purchase_lines");

            migrationBuilder.DropColumn(
                name: "received_quantity",
                table: "purchase_lines");

            migrationBuilder.DropColumn(
                name: "cancelled_quantity",
                table: "purchase_lines");

            migrationBuilder.DropCheckConstraint(
                name: "ck_purchases_status",
                table: "purchases");

            migrationBuilder.DropCheckConstraint(
                name: "ck_purchases_money",
                table: "purchases");

            migrationBuilder.DropColumn(
                name: "received_total",
                table: "purchases");

            migrationBuilder.DropColumn(
                name: "return_deducted_amount",
                table: "purchases");

            migrationBuilder.DropColumn(
                name: "cancelled_remaining_at_utc",
                table: "purchases");

            migrationBuilder.DropColumn(
                name: "cancelled_remaining_by_user_account_id",
                table: "purchases");

            migrationBuilder.AlterColumn<string>(
                name: "status",
                table: "purchases",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(24)",
                oldMaxLength: 24);

            migrationBuilder.AddCheckConstraint(
                name: "ck_purchases_status",
                table: "purchases",
                sql: "status IN ('Draft','Received','Cancelled')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_purchases_money",
                table: "purchases",
                sql: "total >= 0 AND paid_amount >= 0 AND trade_in_value >= 0 AND remaining >= 0");

            migrationBuilder.DropIndex(
                name: "ux_sellers_person",
                table: "sellers");

            migrationBuilder.DropColumn(
                name: "person_id",
                table: "sellers");

            migrationBuilder.DropColumn(
                name: "person_linked_at_utc",
                table: "sellers");

            migrationBuilder.DropColumn(
                name: "person_linked_by_user_account_id",
                table: "sellers");
        }
    }
}
