
using Microsoft.EntityFrameworkCore;
using Warranty.Data;
using Warranty.Dtos;
using Warranty.Enums;
using Warranty.Models;

namespace Warranty.Services;

public sealed class WarrantyCardService(AppDbContext dbContext) : IWarrantyCardService
{
    public async Task<ServiceResult<WarrantyCardResponse>> CreateAsync(
        CreateWarrantyCardRequest request,
        CancellationToken cancellationToken)
    {
        if (request.StartDate == default)
        {
            return ServiceResult<WarrantyCardResponse>.Failure(
                ServiceErrorCode.Invalid, "Start date is required.");
        }

        var today = DateTime.UtcNow.Date;
        var normalizedStartDate = request.StartDate.Date;
        if (normalizedStartDate > today)
            return ServiceResult<WarrantyCardResponse>.Failure(ServiceErrorCode.Invalid,
                "Warranty start date cannot be in the future.");

        var product = await dbContext.Products.SingleOrDefaultAsync(
            candidate => candidate.Id == request.ProductId && !candidate.IsRepairOnly,
            cancellationToken);

        if (product is null)
        {
            return ServiceResult<WarrantyCardResponse>.Failure(
                ServiceErrorCode.Invalid, "Product was not found.");
        }

        // Kiểm tra sản phẩm đã có thẻ bảo hành chưa.
        // Thẻ Voided không được tính là thẻ đang tồn tại.
        var hasExistingCard = await dbContext.WarrantyCards.AnyAsync(
            card => card.ProductId == product.Id &&
                    card.Status != WarrantyStatus.Voided,
            cancellationToken);

        if (hasExistingCard)
        {
            return ServiceResult<WarrantyCardResponse>.Failure(
                ServiceErrorCode.Invalid,
                "Sản phẩm đã có thẻ bảo hành.");
        }

        var customer = await dbContext.Users.SingleOrDefaultAsync(
            candidate => candidate.Id == request.CustomerId &&
                         candidate.Role == UserRole.Customer &&
                         candidate.IsActive,
            cancellationToken);

        if (customer is null)
        {
            return ServiceResult<WarrantyCardResponse>.Failure(
                ServiceErrorCode.Invalid,
                "An active Customer account is required.");
        }

        var startDate = DateTime.SpecifyKind(normalizedStartDate, DateTimeKind.Utc);
        var endDate = startDate.AddMonths(product.WarrantyMonths);
        if (endDate.Date < today)
            return ServiceResult<WarrantyCardResponse>.Failure(ServiceErrorCode.Invalid,
                "Cannot create a warranty card whose warranty period has already expired.");

        var card = new WarrantyCard
        {
            ProductId = product.Id,
            CustomerId = customer.Id,
            StartDate = startDate,
            EndDate = endDate,
            Status = WarrantyStatus.Active,
            Product = product,
            Customer = customer
        };

        dbContext.WarrantyCards.Add(card);

        await dbContext.SaveChangesAsync(cancellationToken);

        return ServiceResult<WarrantyCardResponse>.Success(
            WarrantyCardMapping.ToResponse(card));
    }

    public async Task<ServiceResult<WarrantyCardResponse>> UpdateAsync(
        int warrantyCardId,
        UpdateWarrantyCardRequest request,
        CancellationToken cancellationToken)
    {
        var card = await dbContext.WarrantyCards
            .Include(candidate => candidate.Product)
            .Include(candidate => candidate.Customer)
            .SingleOrDefaultAsync(
                candidate => candidate.Id == warrantyCardId && !candidate.Product.IsRepairOnly,
                cancellationToken);

        if (card is null)
        {
            return ServiceResult<WarrantyCardResponse>.Failure(
                ServiceErrorCode.NotFound,
                "Warranty card was not found.");
        }

        if (request.Status is not null)
        {
            if (!Enum.IsDefined(request.Status.Value))
            {
                return ServiceResult<WarrantyCardResponse>.Failure(
                    ServiceErrorCode.Invalid,
                    "Invalid warranty status.");
            }

            // Không vô hiệu hóa thẻ khi phiếu sửa chữa vẫn chưa đóng.
            if (request.Status.Value == WarrantyStatus.Voided &&
                card.Status != WarrantyStatus.Voided &&
                await dbContext.RepairRequests.AnyAsync(
                    repair => repair.WarrantyCardId == card.Id &&
                              repair.Status != RepairRequestStatus.Returned &&
                              repair.Status != RepairRequestStatus.Cancelled,
                    cancellationToken))
            {
                return ServiceResult<WarrantyCardResponse>.Failure(
                    ServiceErrorCode.Conflict,
                    "Cannot void a warranty card while it has an open repair request.");
            }

            // Không kích hoạt lại thẻ Voided nếu sản phẩm đã có một thẻ hợp lệ khác.
            if (request.Status.Value == WarrantyStatus.Active &&
                card.Status == WarrantyStatus.Voided &&
                await dbContext.WarrantyCards.AnyAsync(
                    other => other.ProductId == card.ProductId &&
                             other.Id != card.Id &&
                             other.Status != WarrantyStatus.Voided,
                    cancellationToken))
            {
                return ServiceResult<WarrantyCardResponse>.Failure(
                    ServiceErrorCode.Conflict,
                    "Another non-voided warranty card already exists for this product.");
            }

            card.Status = request.Status.Value;
        }

        if (request.StartDate is not null)
        {
            var newStartDate = request.StartDate.Value.Date;
            if (newStartDate > DateTime.UtcNow.Date)
                return ServiceResult<WarrantyCardResponse>.Failure(ServiceErrorCode.Invalid,
                    "Warranty start date cannot be in the future.");

            card.StartDate = DateTime.SpecifyKind(newStartDate, DateTimeKind.Utc);
            card.EndDate = card.StartDate.AddMonths(card.Product.WarrantyMonths);
        }

        if (request.EndDate is not null)
        {
            var end = DateTime.SpecifyKind(
                request.EndDate.Value.Date,
                DateTimeKind.Utc);

            if (end < card.StartDate)
            {
                return ServiceResult<WarrantyCardResponse>.Failure(
                    ServiceErrorCode.Invalid,
                    "End date must be on or after start date.");
            }

            card.EndDate = end;
        }

        // Chỉ tự kích hoạt lại thẻ Expired khi ngày hết hạn mới còn hiệu lực.
        // Thẻ Voided là thẻ đã bị vô hiệu hóa và không được tự kích hoạt.
        if (card.Status == WarrantyStatus.Expired)
        {
            card.Status = card.EndDate.Date >= DateTime.UtcNow.Date
                ? WarrantyStatus.Active
                : WarrantyStatus.Expired;
        }

        // Không cho phép đặt Active cho thẻ có ngày hết hạn trong quá khứ.
        if (card.Status == WarrantyStatus.Active &&
            card.EndDate.Date < DateTime.UtcNow.Date)
        {
            card.Status = WarrantyStatus.Expired;
        }

        await dbContext.SaveChangesAsync(cancellationToken);

        return ServiceResult<WarrantyCardResponse>.Success(
            WarrantyCardMapping.ToResponse(card));
    }
}

internal static class WarrantyCardMapping
{
    public static WarrantyCardResponse ToResponse(WarrantyCard card) => new(
        card.Id,
        card.ProductId,
        card.Product.Name,
        card.Product.SerialNumber,
        card.CustomerId,
        card.Customer.FullName,
        card.StartDate,
        card.EndDate,
        card.Status == WarrantyStatus.Active &&
        card.EndDate.Date < DateTime.UtcNow.Date
            ? WarrantyStatus.Expired
            : card.Status);
}
