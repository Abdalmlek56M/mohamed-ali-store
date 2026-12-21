using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Identity.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M72_CollectPickupCashPermission : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.InsertData(
                table: "permissions",
                column: "code",
                value: "Sales.CollectPickupCash");

            // Independent delegatable permission for recording Cash payments on Pickup orders only (P06-DEC-04 ب).
            // Granted to Owner by default; NOT auto-granted to Cashier or inherited from Sales.FulfillStorePickup.
            migrationBuilder.Sql("""
                INSERT INTO role_permissions (role_id, permission_code)
                SELECT r.id, 'Sales.CollectPickupCash'
                FROM roles r
                WHERE r.code = 'Owner'
                ON CONFLICT DO NOTHING;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM role_permissions WHERE permission_code = 'Sales.CollectPickupCash';");

            migrationBuilder.DeleteData(
                table: "permissions",
                keyColumn: "code",
                keyValue: "Sales.CollectPickupCash");
        }
    }
}
