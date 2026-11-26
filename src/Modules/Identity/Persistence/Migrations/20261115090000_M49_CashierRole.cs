using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Identity.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M49_CashierRole : Migration
    {
        private const string CashierId = "6c1f0d52-3a8e-4b7d-9f4a-2e5b8c7d1a90";

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Built-in cashier: sells at the counter (POS), hands over pickup orders, sees orders, customer contact and stock, never costs.
            migrationBuilder.Sql($"""
                INSERT INTO roles (id, code, name)
                VALUES ('{CashierId}', 'Cashier', 'كاشير')
                ON CONFLICT DO NOTHING;
                INSERT INTO role_permissions (role_id, permission_code)
                SELECT r.id, p.code
                FROM roles r
                CROSS JOIN (VALUES ('Sales.CreatePOS'), ('Sales.FulfillStorePickup'), ('Sales.ViewOrders'),
                    ('Sales.ViewCustomerContact'), ('Catalog.View'), ('Inventory.View')) AS p(code)
                WHERE r.code = 'Cashier'
                ON CONFLICT DO NOTHING;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql($"""
                DELETE FROM user_roles WHERE role_id = '{CashierId}';
                DELETE FROM role_permissions WHERE role_id = '{CashierId}';
                DELETE FROM roles WHERE id = '{CashierId}';
                """);
        }
    }
}
