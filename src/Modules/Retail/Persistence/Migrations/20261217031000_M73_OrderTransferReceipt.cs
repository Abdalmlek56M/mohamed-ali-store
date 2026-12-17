using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HardwareStore.Modules.Retail.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class M73_OrderTransferReceipt : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS transfer_receipt_storage_key character varying(260);
                ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS transfer_receipt_status character varying(24);
                ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS transfer_receipt_uploaded_at_utc timestamp with time zone;
                ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS transfer_receipt_review_note character varying(300);
                ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS transfer_receipt_reviewed_at_utc timestamp with time zone;
                ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS transfer_receipt_reviewed_by_user_account_id uuid;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                ALTER TABLE store_orders DROP COLUMN IF EXISTS transfer_receipt_reviewed_by_user_account_id;
                ALTER TABLE store_orders DROP COLUMN IF EXISTS transfer_receipt_reviewed_at_utc;
                ALTER TABLE store_orders DROP COLUMN IF EXISTS transfer_receipt_review_note;
                ALTER TABLE store_orders DROP COLUMN IF EXISTS transfer_receipt_uploaded_at_utc;
                ALTER TABLE store_orders DROP COLUMN IF EXISTS transfer_receipt_status;
                ALTER TABLE store_orders DROP COLUMN IF EXISTS transfer_receipt_storage_key;
                """);
        }
    }
}
