using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M86_OrderPreDeliveryRefunds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "order_pre_delivery_refunds",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    order_id = table.Column<Guid>(type: "uuid", nullable: false),
                    money_account_id = table.Column<Guid>(type: "uuid", nullable: false),
                    amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    idempotency_key = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: true),
                    actor_user_account_id = table.Column<Guid>(type: "uuid", nullable: false),
                    created_at_utc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_order_pre_delivery_refunds", x => x.id);
                    table.CheckConstraint("ck_order_pre_delivery_refunds_amount", "amount > 0");
                    table.ForeignKey(
                        name: "FK_order_pre_delivery_refunds_money_accounts_money_account_id",
                        column: x => x.money_account_id,
                        principalTable: "money_accounts",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_order_pre_delivery_refunds_store_orders_order_id",
                        column: x => x.order_id,
                        principalTable: "store_orders",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_order_pre_delivery_refunds_account",
                table: "order_pre_delivery_refunds",
                column: "money_account_id");

            migrationBuilder.CreateIndex(
                name: "ix_order_pre_delivery_refunds_order",
                table: "order_pre_delivery_refunds",
                column: "order_id");

            migrationBuilder.CreateIndex(
                name: "ux_order_pre_delivery_refunds_order_idempotency",
                table: "order_pre_delivery_refunds",
                columns: new[] { "order_id", "idempotency_key" },
                unique: true,
                filter: "idempotency_key IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "order_pre_delivery_refunds");
        }
    }
}
