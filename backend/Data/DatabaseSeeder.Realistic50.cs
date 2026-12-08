using Microsoft.EntityFrameworkCore;
using Warranty.Enums;
using Warranty.Models;

namespace Warranty.Data;

public static partial class DatabaseSeeder
{
    public static async Task SeedRealistic50Async(AppDbContext db)
    {
        if (await db.RepairRequests.AnyAsync(request =>
            request.Description.StartsWith("[DEMO50]")))
        {
            return;
        }

        var usedCardIds = await db.RepairRequests
            .Select(request => request.WarrantyCardId)
            .Distinct()
            .ToListAsync();

        var cards = await db.WarrantyCards
            .Include(card => card.Product)
            .Where(card => !usedCardIds.Contains(card.Id))
            .OrderBy(card => card.Id)
            .Take(50)
            .ToListAsync();

        var receptionist = await db.Users
            .Where(user => user.Role == UserRole.Receptionist && user.IsActive)
            .OrderBy(user => user.Id)
            .FirstOrDefaultAsync();

        var technician = await db.Users
            .Where(user => user.Role == UserRole.Technician && user.IsActive)
            .OrderBy(user => user.Id)
            .FirstOrDefaultAsync();

        var center = await db.ServiceCenters
            .Where(serviceCenter => serviceCenter.IsActive)
            .OrderBy(serviceCenter => serviceCenter.Id)
            .FirstOrDefaultAsync();

        var parts = await db.Parts
            .Where(part => part.IsActive && part.StockQuantity > 0)
            .OrderBy(part => part.Id)
            .ToListAsync();

        if (cards.Count < 50)
        {
            throw new InvalidOperationException(
                "Can thiet it nhat 50 the bao hanh chua co yeu cau sua chua.");
        }

        if (receptionist is null || technician is null)
        {
            throw new InvalidOperationException(
                "Khong tim thay nhan vien tiep nhan hoac ky thuat vien dang hoat dong.");
        }

        if (center is null || parts.Count == 0)
        {
            throw new InvalidOperationException(
                "Can co trung tam bao hanh va linh kien dang hoat dong.");
        }

        if (parts.Sum(part => part.StockQuantity) < 50)
        {
            throw new InvalidOperationException(
                "Tong ton kho linh kien khong du de tao 50 chi tiet sua chua.");
        }

        var descriptions = new[]
        {
            "Pin thiet bi giam nhanh, can kiem tra dung luong va kha nang sac.",
            "Man hinh xuat hien soc ngang khi su dung trong thoi gian dai.",
            "Thiet bi khong nhan bo sac du da thu nhieu nguon dien.",
            "Camera sau khong lay net tu dong, hinh anh thuong bi mo.",
            "Loa phat am thanh re khi tang am luong.",
            "Ban phim co mot so phim khong phan hoi.",
            "Quat tan nhiet phat ra tieng on khi chay tac vu nang.",
            "Cong USB ket noi chap choi voi thiet bi ngoai vi.",
            "Thiet bi thuong xuyen mat ket noi Wi-Fi.",
            "Man hinh cam ung phan hoi cham o mot so khu vuc.",
            "May in keo nhieu to giay cung luc.",
            "Pin thiet bi co dau hieu chai sau thoi gian dai su dung.",
            "Man hinh nhap nhay khi dieu chinh do sang.",
            "Thiet bi tu khoi dong lai trong qua trinh su dung.",
            "Micro thu am nho va khong on dinh.",
            "Cong sac bi long, can kiem tra chan tiep xuc.",
            "May nong bat thuong khi chay ung dung.",
            "Thiet bi khong nhan the nho.",
            "Am thanh tai nghe chi phat o mot ben.",
            "May chieu hien thi hinh anh khong dong deu."
        };

        var feedbackComments = new[]
        {
            "Nhan vien tu van ro rang, thiet bi hoat dong on dinh sau sua chua.",
            "Thoi gian xu ly hop ly, thong tin duoc cap nhat day du.",
            "Ky thuat vien kiem tra can than va giai thich de hieu.",
            "Thiet bi da hoat dong binh thuong sau khi nhan lai.",
            "Quy trinh tiep nhan va ban giao kha thuan tien.",
            "Nhan vien ho tro nhiet tinh, ket qua sua chua tot.",
            "Toi hai long voi chat luong dich vu.",
            "Thong tin chi phi duoc giai thich ro rang.",
            "Thiet bi duoc ban giao dung tinh trang da thong bao.",
            "Dich vu tot, mong muon tiep tuc duoc ho tro khi can."
        };

        var requests = new List<RepairRequest>();
        var histories = new List<RepairRequestStatusHistory>();
        var requestParts = new List<RepairRequestPart>();
        var invoices = new List<Invoice>();
        var payments = new List<Payment>();
        var feedbacks = new List<Feedback>();
        var notifications = new List<Notification>();

        var now = DateTime.UtcNow;
        var partIndex = 0;

        await using var transaction = await db.Database.BeginTransactionAsync();

        for (var i = 0; i < 50; i++)
        {
            var card = cards[i];

            var part = parts[partIndex];
            while (part.StockQuantity <= 0)
            {
                partIndex = (partIndex + 1) % parts.Count;
                part = parts[partIndex];
            }

            part.StockQuantity--;
            partIndex = (partIndex + 1) % parts.Count;

            var createdAt = now.AddDays(-(i * 2 + 5));
            var completedAt = createdAt.AddDays(2 + i % 5);
            var isReturned = i % 5 == 4;
            var status = isReturned
                ? RepairRequestStatus.Returned
                : RepairRequestStatus.Completed;
            var laborCost = (i % 5 + 1) * 100_000m;
            var partsTotal = part.UnitPrice;
            var totalAmount = partsTotal + laborCost;

            var request = new RepairRequest
            {
                WarrantyCardId = card.Id,
                ServiceCenterId = center.Id,
                ReceptionistId = receptionist.Id,
                TechnicianId = technician.Id,
                Description = $"[DEMO50] {descriptions[i % descriptions.Length]}",
                Status = status,
                IsChargeable = true,
                LaborCost = laborCost,
                CreatedAt = createdAt,
                UpdatedAt = isReturned ? completedAt.AddHours(2) : completedAt
            };
            requests.Add(request);

            histories.Add(new RepairRequestStatusHistory
            {
                RepairRequest = request,
                OldStatus = null,
                NewStatus = RepairRequestStatus.Received,
                ChangedBy = receptionist.Id,
                ChangedAt = createdAt
            });
            histories.Add(new RepairRequestStatusHistory
            {
                RepairRequest = request,
                OldStatus = RepairRequestStatus.Received,
                NewStatus = RepairRequestStatus.InProgress,
                ChangedBy = technician.Id,
                ChangedAt = createdAt.AddHours(3)
            });
            histories.Add(new RepairRequestStatusHistory
            {
                RepairRequest = request,
                OldStatus = RepairRequestStatus.InProgress,
                NewStatus = RepairRequestStatus.Completed,
                ChangedBy = technician.Id,
                ChangedAt = completedAt
            });

            if (isReturned)
            {
                histories.Add(new RepairRequestStatusHistory
                {
                    RepairRequest = request,
                    OldStatus = RepairRequestStatus.Completed,
                    NewStatus = RepairRequestStatus.Returned,
                    ChangedBy = receptionist.Id,
                    ChangedAt = completedAt.AddHours(2)
                });
            }

            requestParts.Add(new RepairRequestPart
            {
                RepairRequest = request,
                PartId = part.Id,
                Quantity = 1,
                UnitPrice = part.UnitPrice,
                AddedAt = completedAt.AddHours(-2)
            });

            var invoice = new Invoice
            {
                RepairRequest = request,
                InvoiceNumber = $"DEMO50-{now:yyyyMMdd}-{i + 1:D3}",
                PartsTotal = partsTotal,
                LaborTotal = laborCost,
                TotalAmount = totalAmount,
                Status = InvoiceStatus.Paid,
                IssuedAt = completedAt,
                PaidAt = completedAt.AddHours(1)
            };
            invoices.Add(invoice);

            payments.Add(new Payment
            {
                Invoice = invoice,
                ReceivedById = receptionist.Id,
                Amount = totalAmount,
                Method = (PaymentMethod)(i % 3),
                Note = "Thanh toan day du hoa don sua chua.",
                PaidAt = completedAt.AddHours(1)
            });

            feedbacks.Add(new Feedback
            {
                RepairRequest = request,
                CustomerId = card.CustomerId,
                Rating = i % 5 + 1,
                Comment = feedbackComments[i % feedbackComments.Length],
                CreatedAt = completedAt.AddDays(1)
            });

            notifications.Add(new Notification
            {
                UserId = card.CustomerId,
                RepairRequest = request,
                Type = NotificationType.RepairStatusChanged,
                Title = $"Cap nhat yeu cau sua chua #{i + 1:D3}",
                Message = isReturned
                    ? $"Thiet bi {card.Product.Name} da duoc sua chua va ban giao."
                    : $"Yeu cau sua chua thiet bi {card.Product.Name} da hoan thanh.",
                IsRead = i % 3 == 0,
                CreatedAt = completedAt
            });
        }

        db.RepairRequests.AddRange(requests);
        await db.SaveChangesAsync();

        db.RepairRequestStatusHistories.AddRange(histories);
        db.RepairRequestParts.AddRange(requestParts);
        db.Invoices.AddRange(invoices);
        db.Payments.AddRange(payments);
        db.Feedbacks.AddRange(feedbacks);
        db.Notifications.AddRange(notifications);

        await db.SaveChangesAsync();
        await transaction.CommitAsync();
    }
}
