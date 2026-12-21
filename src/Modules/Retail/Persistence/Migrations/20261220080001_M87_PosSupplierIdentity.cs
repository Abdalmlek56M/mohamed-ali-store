using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M87_PosSupplierIdentity : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "pos_supplier_id",
                table: "store_orders",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "pos_supplier_person_id",
                table: "store_orders",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_store_orders_pos_supplier_person",
                table: "store_orders",
                column: "pos_supplier_person_id",
                filter: "pos_supplier_person_id IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_store_orders_pos_supplier_person",
                table: "store_orders");

            migrationBuilder.DropColumn(
                name: "pos_supplier_id",
                table: "store_orders");

            migrationBuilder.DropColumn(
                name: "pos_supplier_person_id",
                table: "store_orders");
        }
    }
}
