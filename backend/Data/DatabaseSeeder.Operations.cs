using Microsoft.EntityFrameworkCore;
using Warranty.Enums;
using Warranty.Models;

namespace Warranty.Data;

public static partial class DatabaseSeeder
{
    private static async Task SeedOperationalDemoAsync(AppDbContext db)
    {
        // Only distribute synthetic demo accounts; never overwrite a real user's branch.
        var centers = await db.ServiceCenters.Where(c => c.IsActive).OrderBy(c => c.Id).ToListAsync();
        if (centers.Count > 0)
        {
            var staff = await db.Users.Where(u => u.ServiceCenterId == null && u.Email.EndsWith("@demo.warranty.local") &&
                (u.Role == UserRole.Technician || u.Role == UserRole.Manager || u.Role == UserRole.Receptionist))
                .OrderBy(u => u.Email).ToListAsync();
            foreach (var group in staff.GroupBy(u => u.Role))
            {
                var i = 0;
                foreach (var user in group) user.ServiceCenterId = centers[i++ % centers.Count].Id;
            }
        }
        // A current, unused warranty for the primary demo customer; old fixed-date seed cards may expire.
        const string demoSerial = "DEMO-ACTIVE-001";
        var demoCustomer = await db.Users.SingleOrDefaultAsync(u => u.Email == "customer01@warranty.local" && u.IsActive);
        if (demoCustomer is not null && !await db.Products.AnyAsync(p => p.SerialNumber == demoSerial))
        {
            var today = DateTime.UtcNow.Date;
            db.WarrantyCards.Add(new WarrantyCard
            {
                Customer = demoCustomer,
                Product = new Product { Name = "Laptop demo còn bảo hành", Brand = "Demo", Model = "Active 24", SerialNumber = demoSerial, WarrantyMonths = 24 },
                StartDate = today,
                EndDate = today.AddMonths(24),
                Status = WarrantyStatus.Active
            });
        }
        var definitions = new (string Code, string Name, string Description, decimal Price, int Stock)[]
        {
            ("DEMO-PIN-SS-S23", "Pin Samsung Galaxy S23", "Điện thoại - pin thay thế", 780000m, 24),
            ("DEMO-LCD-IP11", "Màn hình iPhone 11 LCD", "Điện thoại - cụm hiển thị", 1250000m, 16),
            ("DEMO-USB-A54", "Bo sạc Galaxy A54", "Điện thoại - cổng USB-C", 320000m, 40),
            ("DEMO-CAM-IP13", "Camera trước iPhone 13", "Điện thoại - camera", 950000m, 10),
            ("DEMO-MIC-IP12", "Cáp microphone iPhone 12", "Điện thoại - âm thanh", 290000m, 30),
            ("DEMO-SSD-1TB", "SSD NVMe 1TB", "Laptop/PC - lưu trữ", 1690000m, 36),
            ("DEMO-RAM-DDR5-16", "RAM DDR5 SODIMM 16GB", "Laptop - bộ nhớ", 1350000m, 28),
            ("DEMO-LCD-156", "Màn hình laptop 15.6 inch FHD", "Laptop - 30 pin eDP", 1950000m, 15),
            ("DEMO-FAN-HP", "Quạt tản nhiệt HP Pavilion", "Laptop - làm mát", 350000m, 30),
            ("DEMO-DC-ASUS", "Jack nguồn Asus", "Laptop - cấp nguồn", 150000m, 55),
            ("DEMO-WIFI-AX", "Card Wi-Fi 6 AX200", "Laptop - kết nối", 490000m, 28),
            ("DEMO-THERMAL", "Keo tản nhiệt 4g", "Laptop/PC - vật tư", 100000m, 80),
            ("DEMO-PSU-650", "Nguồn máy tính 650W", "PC - bộ nguồn ATX", 1450000m, 14),
            ("DEMO-FAN-120", "Quạt case 120mm PWM", "PC - làm mát", 180000m, 48),
            ("DEMO-ATX-24", "Cáp nguồn ATX 24 pin", "PC - dây kết nối", 120000m, 40),
            ("DEMO-TAB-IPAD", "Pin iPad Gen 9", "Máy tính bảng - pin", 1150000m, 18),
            ("DEMO-TAB-S6", "Cổng sạc Galaxy Tab S6 Lite", "Máy tính bảng - sạc", 380000m, 25),
            ("DEMO-LED-27", "Dải đèn nền màn hình 27 inch", "Màn hình - backlight", 520000m, 20),
            ("DEMO-MON-POWER", "Bo nguồn màn hình 24 inch", "Màn hình - nguồn", 590000m, 14),
            ("DEMO-HDMI-BOARD", "Bo HDMI màn hình", "Màn hình - tín hiệu", 450000m, 14),
            ("DEMO-PRINT-ROLLER", "Bộ con lăn kéo giấy Canon", "Máy in - cơ khí", 220000m, 35),
            ("DEMO-PRINT-HEAD", "Đầu in phun màu", "Máy in - đầu phun", 1450000m, 8),
            ("DEMO-PRINT-DRUM", "Trống máy in laser 12A", "Máy in - vật tư", 230000m, 45),
            ("DEMO-ROUTER-12V", "Adapter router 12V 2A", "Thiết bị mạng - nguồn", 165000m, 60),
            ("DEMO-HEADSET-PAD", "Đệm tai nghe over-ear", "Âm thanh - phụ kiện", 180000m, 40),
            ("DEMO-SPEAKER-BAT", "Pin loa Bluetooth 18650", "Âm thanh - pin", 250000m, 36),
            ("DEMO-WATCH-BAT", "Pin đồng hồ thông minh", "Wearable - pin", 420000m, 20),
            ("DEMO-CAM-FLEX", "Cáp flex máy ảnh", "Máy ảnh - kết nối", 350000m, 14),
            ("DEMO-KEY-SWITCH", "Switch bàn phím cơ (10 cái)", "Phụ kiện - bàn phím", 150000m, 50),
            ("DEMO-MOUSE-SWITCH", "Micro switch chuột máy tính", "Phụ kiện - chuột", 35000m, 90)
        };
        var existing = await db.Parts.Select(p => p.Code).ToHashSetAsync();
        db.Parts.AddRange(definitions.Where(d => !existing.Contains(d.Code)).Select(d => new Part
        { Code = d.Code, Name = d.Name, Description = d.Description, UnitPrice = d.Price, StockQuantity = d.Stock }));
        await db.SaveChangesAsync();
    }
}
