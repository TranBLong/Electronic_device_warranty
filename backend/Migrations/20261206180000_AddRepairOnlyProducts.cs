using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable
namespace Warranty.Migrations;

public partial class AddRepairOnlyProducts : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint("CK_Products_WarrantyMonths", "Products");
        migrationBuilder.AddColumn<bool>(name: "IsRepairOnly", table: "Products", type: "bit", nullable: false, defaultValue: false);
        migrationBuilder.AddCheckConstraint("CK_Products_WarrantyMonths", "Products", "([IsRepairOnly] = 0 AND [WarrantyMonths] > 0) OR ([IsRepairOnly] = 1 AND [WarrantyMonths] = 0)");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint("CK_Products_WarrantyMonths", "Products");
        // Preserve historical repair data on downgrade; legacy schema cannot represent zero warranty months.
        migrationBuilder.Sql("UPDATE Products SET WarrantyMonths = 1 WHERE IsRepairOnly = 1");
        migrationBuilder.DropColumn("IsRepairOnly", "Products");
        migrationBuilder.AddCheckConstraint("CK_Products_WarrantyMonths", "Products", "[WarrantyMonths] > 0");
    }
}
