using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Identity.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M70_TesterRole : Migration
    {
        private const string TesterRoleId = "9d4e7f21-5b3c-4e8a-8c2d-7a1f6e3b9d04";

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.InsertData(
                table: "permissions",
                column: "code",
                value: "Storefront.PreviewMaintenance");

            // Built-in Tester role: previews storefront during maintenance & inspects scheduled/staging items read-only (never costs, writes, or finances).
            // Also grants Storefront.PreviewMaintenance to Owner.
            migrationBuilder.Sql($"""
                INSERT INTO roles (id, code, name)
                VALUES ('{TesterRoleId}', 'Tester', 'مُختبر النظام')
                ON CONFLICT DO NOTHING;

                INSERT INTO role_permissions (role_id, permission_code)
                SELECT r.id, p.code
                FROM roles r
                CROSS JOIN (VALUES ('Storefront.PreviewMaintenance'), ('Catalog.View'), ('Inventory.View')) AS p(code)
                WHERE r.code = 'Tester'
                ON CONFLICT DO NOTHING;

                INSERT INTO role_permissions (role_id, permission_code)
                SELECT r.id, 'Storefront.PreviewMaintenance'
                FROM roles r
                WHERE r.code = 'Owner'
                ON CONFLICT DO NOTHING;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql($"""
                DELETE FROM role_permissions WHERE permission_code = 'Storefront.PreviewMaintenance';
                DELETE FROM user_roles WHERE role_id = '{TesterRoleId}';
                DELETE FROM role_permissions WHERE role_id = '{TesterRoleId}';
                DELETE FROM roles WHERE id = '{TesterRoleId}';
                """);

            migrationBuilder.DeleteData(
                table: "permissions",
                keyColumn: "code",
                keyValue: "Storefront.PreviewMaintenance");
        }
    }
}
