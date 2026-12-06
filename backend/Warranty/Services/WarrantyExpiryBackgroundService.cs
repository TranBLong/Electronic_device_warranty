using Microsoft.EntityFrameworkCore;
using Warranty.Data;
using Warranty.Enums;
using Warranty.Services;

namespace Warranty.Services;

public sealed class WarrantyExpiryBackgroundService(
    IServiceScopeFactory scopeFactory,
    ILogger<WarrantyExpiryBackgroundService> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromHours(1);

    // Cảnh báo trước 30 ngày
    private const int ReminderDays = 30;

    protected override async Task ExecuteAsync(
        CancellationToken stoppingToken)
    {
        logger.LogInformation(
            "WarrantyExpiryBackgroundService started");

        await Task.Delay(
            TimeSpan.FromSeconds(20),
            stoppingToken);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await ProcessWarrantyCardsAsync(stoppingToken);
            }
            catch (OperationCanceledException)
                when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogError(
                    ex,
                    "Warranty expiry background job failed");
            }

            await Task.Delay(Interval, stoppingToken);
        }
    }

    private async Task ProcessWarrantyCardsAsync(
        CancellationToken cancellationToken)
    {
        await using var scope = scopeFactory.CreateAsyncScope();

        var db = scope.ServiceProvider
            .GetRequiredService<AppDbContext>();

        var notificationService = scope.ServiceProvider
            .GetRequiredService<NotificationService>();

        var today = DateTime.UtcNow.Date;
        var reminderLimit = today.AddDays(ReminderDays + 1);

        // 1. Tìm các thẻ bảo hành sắp hết hạn trong 30 ngày
        var upcomingCards = await db.WarrantyCards
            .AsNoTracking()
            .Include(card => card.Product)
            .Where(card =>
                card.Status == WarrantyStatus.Active &&
                card.EndDate >= today &&
                card.EndDate < reminderLimit)
            .ToListAsync(cancellationToken);

        var notificationCount = 0;

        foreach (var card in upcomingCards)
        {
            var title = $"Sắp hết hạn bảo hành #{card.Id}";

            // 2. Kiểm tra thông báo đã được tạo hay chưa
            var alreadyNotified = await db.Notifications
                .AnyAsync(notification =>
                    notification.UserId == card.CustomerId &&
                    notification.Type == NotificationType.WarrantyExpiring &&
                    notification.Title == title,
                    cancellationToken);

            if (alreadyNotified)
            {
                continue;
            }

            // 3. Tính số ngày còn lại
            var remainingDays = (card.EndDate.Date - today).Days;

            var message =
                $"Sản phẩm {card.Product.Name} " +
                $"(Serial: {card.Product.SerialNumber}) " +
                $"sắp hết hạn bảo hành. " +
                $"Mã phiếu bảo hành: #{card.Id}. " +
                $"Ngày hết hạn: {card.EndDate:dd/MM/yyyy}. " +
                $"Còn {remainingDays} ngày bảo hành.";

            // 4. Tạo thông báo cho khách hàng
            await notificationService.NotifyAsync(
                userId: card.CustomerId,
                title: title,
                message: message,
                type: NotificationType.WarrantyExpiring);

            notificationCount++;
        }

        if (notificationCount > 0)
        {
            logger.LogInformation(
                "Created {Count} warranty expiring notifications",
                notificationCount);
        }

        // 5. Cập nhật trạng thái những thẻ đã hết hạn
        var expiredCards = await db.WarrantyCards
            .Where(card =>
                card.Status == WarrantyStatus.Active &&
                card.EndDate < today)
            .ToListAsync(cancellationToken);

        if (expiredCards.Count > 0)
        {
            foreach (var card in expiredCards)
            {
                card.Status = WarrantyStatus.Expired;
            }

            await db.SaveChangesAsync(cancellationToken);

            logger.LogInformation(
                "Expired {Count} warranty cards",
                expiredCards.Count);
        }
    }
}