
using Microsoft.EntityFrameworkCore;
using Warranty.Data;
using Warranty.Dtos;
using Warranty.Enums;
using Warranty.Models;

namespace Warranty.Services;

public sealed class RepairRequestService(AppDbContext dbContext)
    : IRepairRequestService
{
    public async Task<ServiceResult<RepairRequestResponse>> CreateAsync(
        CreateRepairRequest request,
        int actorId,
        bool isCustomer,
        bool isReceptionist,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Description))
            return Failure<RepairRequestResponse>(ServiceErrorCode.Invalid, "Nhập nội dung sửa chữa.");

        var sourceCount = (request.WarrantyCardId > 0 ? 1 : 0)
            + (request.CatalogProductId.HasValue ? 1 : 0)
            + (!string.IsNullOrWhiteSpace(request.ProductName) ? 1 : 0);
        if (sourceCount != 1)
            return Failure<RepairRequestResponse>(ServiceErrorCode.Invalid, "Chọn đúng một cách nhập thiết bị.");

        var actor = await dbContext.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == actorId, cancellationToken);
        var centerId = request.ServiceCenterId ?? (isCustomer ? null : actor?.ServiceCenterId);
        var center = centerId.HasValue
            ? await dbContext.ServiceCenters.SingleOrDefaultAsync(c => c.Id == centerId && c.IsActive, cancellationToken)
            : null;
        if (centerId.HasValue && center is null)
            return Failure<RepairRequestResponse>(ServiceErrorCode.Invalid, "Cơ sở không tồn tại hoặc đã ngừng hoạt động.");
        if (centerId is null && await dbContext.ServiceCenters.AnyAsync(c => c.IsActive, cancellationToken))
            return Failure<RepairRequestResponse>(ServiceErrorCode.Invalid, "Vui lòng chọn cơ sở tiếp nhận.");

        WarrantyCard warrantyCard;
        var repairOnly = request.WarrantyCardId == 0;
        if (!repairOnly)
        {
            var card = await dbContext.WarrantyCards.Include(c => c.Product).Include(c => c.Customer)
                .SingleOrDefaultAsync(c => c.Id == request.WarrantyCardId && !c.Product.IsRepairOnly, cancellationToken);
            if (card is null)
                return Failure<RepairRequestResponse>(ServiceErrorCode.Invalid, "Warranty card was not found.");
            if (isCustomer && card.CustomerId != actorId)
                return Failure<RepairRequestResponse>(ServiceErrorCode.Forbidden, "Customer does not own this warranty card.");
            if (card.Status != WarrantyStatus.Active || card.EndDate.Date < DateTime.UtcNow.Date)
                return Failure<RepairRequestResponse>(ServiceErrorCode.Invalid, "Repair requests require an active, unexpired warranty.");
            if (await dbContext.RepairRequests.AnyAsync(r => r.WarrantyCardId == card.Id &&
                    r.Status != RepairRequestStatus.Returned && r.Status != RepairRequestStatus.Cancelled, cancellationToken))
                return Failure<RepairRequestResponse>(ServiceErrorCode.Conflict, "This warranty card already has an open repair request.");
            warrantyCard = card;
        }
        else
        {
            var customerId = isCustomer ? actorId : request.CustomerId;
            if (isCustomer && request.CustomerId.HasValue && request.CustomerId.Value != actorId)
                return Failure<RepairRequestResponse>(ServiceErrorCode.Forbidden, "Không thể tạo yêu cầu cho khách hàng khác.");
            var customer = await dbContext.Users.SingleOrDefaultAsync(u => u.Id == customerId && u.Role == UserRole.Customer && u.IsActive, cancellationToken);
            if (customer is null)
                return Failure<RepairRequestResponse>(ServiceErrorCode.Invalid, "Chọn khách hàng đang hoạt động.");
            Product? template = null;
            if (request.CatalogProductId.HasValue)
            {
                template = await dbContext.Products.AsNoTracking().SingleOrDefaultAsync(p => p.Id == request.CatalogProductId && !p.IsRepairOnly, cancellationToken);
                if (template is null)
                    return Failure<RepairRequestResponse>(ServiceErrorCode.Invalid, "Sản phẩm mẫu không tồn tại.");
            }
            var today = DateTime.UtcNow.Date;
            warrantyCard = new WarrantyCard
            {
                Product = new Product
                {
                    Name = template?.Name ?? request.ProductName!.Trim(),
                    Brand = template?.Brand ?? "Khách cung cấp",
                    Model = template?.Model ?? "Chưa xác định",
                    CategoryId = template?.CategoryId,
                    SerialNumber = $"REPAIR-{Guid.NewGuid():N}".ToUpperInvariant(),
                    WarrantyMonths = 0,
                    IsRepairOnly = true
                },
                Customer = customer,
                CustomerId = customer.Id,
                StartDate = today,
                EndDate = today,
                Status = WarrantyStatus.Voided
            };
        }

        var repairRequest = new RepairRequest
        {
            WarrantyCard = warrantyCard,
            ServiceCenterId = centerId,
            ServiceCenter = center,
            ReceptionistId = isReceptionist ? actorId : null,
            Description = request.Description.Trim(),
            IsChargeable = repairOnly,
            Status = RepairRequestStatus.Received
        };

        repairRequest.StatusHistory.Add(new RepairRequestStatusHistory
        {
            OldStatus = null,
            NewStatus = RepairRequestStatus.Received,
            ChangedBy = actorId
        });

        dbContext.RepairRequests.Add(repairRequest);
        await dbContext.SaveChangesAsync(cancellationToken);

        repairRequest.WarrantyCard = warrantyCard;

        return ServiceResult<RepairRequestResponse>.Success(
            RepairRequestMapping.ToResponse(repairRequest));
    }

    public async Task<ServiceResult<RepairRequestResponse>> AssignTechnicianAsync(
        int repairRequestId,
        int technicianId,
        CancellationToken cancellationToken)
    {
        var repairRequest = await GetRequestQuery(tracking: true)
            .SingleOrDefaultAsync(
                candidate => candidate.Id == repairRequestId,
                cancellationToken);

        if (repairRequest is null)
        {
            return Failure<RepairRequestResponse>(
                ServiceErrorCode.NotFound,
                "Repair request was not found.");
        }

        // Chỉ được phân công khi phiếu còn trong quy trình tiếp nhận/sửa chữa.
        if (repairRequest.Status is not (
            RepairRequestStatus.Received or
            RepairRequestStatus.InProgress))
        {
            return Failure<RepairRequestResponse>(
                ServiceErrorCode.Invalid,
                "A technician can only be assigned to a Received or InProgress request.");
        }

        var technician = await dbContext.Users.SingleOrDefaultAsync(
            user => user.Id == technicianId &&
                    user.Role == UserRole.Technician &&
                    user.IsActive,
            cancellationToken);

        if (technician is null)
        {
            return Failure<RepairRequestResponse>(
                ServiceErrorCode.Invalid,
                "An active Technician account is required.");
        }

        if (!technician.ServiceCenterId.HasValue && await dbContext.ServiceCenters.AnyAsync(c => c.IsActive, cancellationToken))
            return Failure<RepairRequestResponse>(ServiceErrorCode.Invalid, "Kỹ thuật viên chưa được gán cơ sở.");
        if (repairRequest.ServiceCenterId.HasValue && technician.ServiceCenterId != repairRequest.ServiceCenterId)
            return Failure<RepairRequestResponse>(ServiceErrorCode.Invalid, "Kỹ thuật viên không thuộc cơ sở tiếp nhận.");
        if (technician.ServiceCenterId.HasValue && !await dbContext.ServiceCenters.AnyAsync(c => c.Id == technician.ServiceCenterId && c.IsActive, cancellationToken))
            return Failure<RepairRequestResponse>(ServiceErrorCode.Invalid, "Cơ sở của kỹ thuật viên đã ngừng hoạt động.");
        repairRequest.ServiceCenterId ??= technician.ServiceCenterId;
        repairRequest.ServiceCenter = repairRequest.ServiceCenterId.HasValue
            ? await dbContext.ServiceCenters.FindAsync(new object[] { repairRequest.ServiceCenterId.Value }, cancellationToken) : null;
        repairRequest.TechnicianId = technician.Id;
        repairRequest.Technician = technician;
        repairRequest.UpdatedAt = DateTime.UtcNow;
        repairRequest.RowVersion = Guid.NewGuid();

        dbContext.Notifications.Add(new Notification
        {
            UserId = technician.Id,
            RepairRequestId = repairRequest.Id,
            Type = NotificationType.TechnicianAssigned,
            Title = "Bạn được phân công phiếu sửa chữa",
            Message = $"Bạn vừa được phân công xử lý phiếu sửa chữa #{repairRequest.Id}.",
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        });

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict<RepairRequestResponse>(
                "Repair request was changed by another user. Please reload.");
        }

        return ServiceResult<RepairRequestResponse>.Success(
            RepairRequestMapping.ToResponse(repairRequest));
    }

    public async Task<ServiceResult<RepairRequestResponse>> ChangeStatusAsync(
        int repairRequestId,
        ChangeRepairStatusRequest request,
        int actorId,
        bool isTechnician,
        bool isManagerOrAdmin,
        CancellationToken cancellationToken,
        bool isReceptionist = false)
    {
        if (!Enum.IsDefined(request.Status))
        {
            return Failure<RepairRequestResponse>(
                ServiceErrorCode.Invalid,
                "Repair request status is invalid.");
        }

        var repairRequest = await GetRequestQuery(tracking: true)
            .SingleOrDefaultAsync(
                candidate => candidate.Id == repairRequestId,
                cancellationToken);

        if (repairRequest is null)
        {
            return Failure<RepairRequestResponse>(
                ServiceErrorCode.NotFound,
                "Repair request was not found.");
        }

        if (isTechnician &&
            !isManagerOrAdmin &&
            repairRequest.TechnicianId != actorId)
        {
            return Failure<RepairRequestResponse>(
                ServiceErrorCode.Forbidden,
                "Technicians can only update assigned requests.");
        }

        if (repairRequest.Status == request.Status)
        {
            return Failure<RepairRequestResponse>(
                ServiceErrorCode.Invalid,
                "The repair request already has this status.");
        }

        if (repairRequest.Status is
            RepairRequestStatus.Returned or
            RepairRequestStatus.Cancelled)
        {
            return Failure<RepairRequestResponse>(
                ServiceErrorCode.Invalid,
                "A terminal repair request cannot change status.");
        }

        // Hủy phiếu phải đi qua CancelAsync để hoàn kho và ghi lịch sử.
        if (request.Status == RepairRequestStatus.Cancelled)
        {
            return Failure<RepairRequestResponse>(
                ServiceErrorCode.Invalid,
                "Use the dedicated cancellation operation to cancel a repair request.");
        }

        // Không được bắt đầu sửa chữa khi chưa có kỹ thuật viên phụ trách.
        if (repairRequest.Status == RepairRequestStatus.Received &&
            request.Status == RepairRequestStatus.InProgress &&
            repairRequest.TechnicianId is null)
        {
            return Failure<RepairRequestResponse>(
                ServiceErrorCode.Invalid,
                "Assign an active technician before starting the repair.");
        }

        // Quy trình hợp lệ: Received -> InProgress -> Completed -> Returned.
        var isValidTransition =
            (repairRequest.Status == RepairRequestStatus.Received &&
             request.Status == RepairRequestStatus.InProgress) ||
            (repairRequest.Status == RepairRequestStatus.InProgress &&
             request.Status == RepairRequestStatus.Completed) ||
            (repairRequest.Status == RepairRequestStatus.Completed &&
             request.Status == RepairRequestStatus.Returned);

        if (!isValidTransition)
        {
            return Failure<RepairRequestResponse>(
                ServiceErrorCode.Invalid,
                $"Invalid status transition: {repairRequest.Status} -> {request.Status}.");
        }

        // Receptionist chỉ xác nhận bàn giao máy, không sửa trạng thái kỹ thuật.
        if (isReceptionist && request.Status != RepairRequestStatus.Returned)
            return Failure<RepairRequestResponse>(ServiceErrorCode.Forbidden,
                "Receptionists can only confirm device handover (Returned).");

        // Technician chỉ được bắt đầu hoặc hoàn tất công việc sửa chữa.
        if (isTechnician &&
            !isManagerOrAdmin &&
            request.Status == RepairRequestStatus.Returned)
        {
            return Failure<RepairRequestResponse>(
                ServiceErrorCode.Forbidden,
                "Technicians cannot mark a repair request as Returned.");
        }

        var oldStatus = repairRequest.Status;

        repairRequest.Status = request.Status;
        repairRequest.UpdatedAt = DateTime.UtcNow;
        repairRequest.RowVersion = Guid.NewGuid();

        repairRequest.StatusHistory.Add(new RepairRequestStatusHistory
        {
            OldStatus = oldStatus,
            NewStatus = request.Status,
            ChangedBy = actorId
        });

        dbContext.Notifications.Add(new Notification
        {
            UserId = repairRequest.WarrantyCard.CustomerId,
            RepairRequestId = repairRequest.Id,
            Type = NotificationType.RepairStatusChanged,
            Title = "Trạng thái phiếu sửa chữa đã thay đổi",
            Message = $"Phiếu sửa chữa #{repairRequest.Id} đã chuyển từ {oldStatus} sang {request.Status}.",
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        });

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict<RepairRequestResponse>(
                "Repair request was changed by another user. Please reload.");
        }

        return ServiceResult<RepairRequestResponse>.Success(
            RepairRequestMapping.ToResponse(repairRequest));
    }

    public async Task<ServiceResult<RepairRequestResponse>> ReopenAsync(
        int repairRequestId,
        string reason,
        int actorId,
        CancellationToken cancellationToken)
    {
        var normalizedReason = reason?.Trim();
        if (string.IsNullOrWhiteSpace(normalizedReason) || normalizedReason.Length < 5)
            return Failure<RepairRequestResponse>(ServiceErrorCode.Invalid,
                "A reason of at least 5 characters is required to reopen a repair request.");
        if (normalizedReason.Length > 1000)
            return Failure<RepairRequestResponse>(ServiceErrorCode.Invalid,
                "The reopen reason cannot exceed 1000 characters.");

        var repairRequest = await GetRequestQuery(tracking: true)
            .SingleOrDefaultAsync(candidate => candidate.Id == repairRequestId, cancellationToken);
        if (repairRequest is null)
            return Failure<RepairRequestResponse>(ServiceErrorCode.NotFound, "Repair request was not found.");
        if (repairRequest.Status != RepairRequestStatus.Completed)
            return Failure<RepairRequestResponse>(ServiceErrorCode.Invalid,
                "Only Completed repair requests can be reopened.");
        if (await dbContext.Feedbacks.AnyAsync(f => f.RepairRequestId == repairRequestId, cancellationToken))
            return Conflict<RepairRequestResponse>("Phiếu đã được đánh giá; không thể mở lại và đổi người được đánh giá.");

        if (await dbContext.Invoices.AnyAsync(
            invoice => invoice.RepairRequestId == repairRequestId, cancellationToken))
            return Failure<RepairRequestResponse>(ServiceErrorCode.Conflict,
                "A repair request cannot be reopened after an invoice has been issued.");

        var oldStatus = repairRequest.Status;
        repairRequest.Status = RepairRequestStatus.InProgress;
        repairRequest.UpdatedAt = DateTime.UtcNow;
        repairRequest.RowVersion = Guid.NewGuid();
        repairRequest.StatusHistory.Add(new RepairRequestStatusHistory
        {
            OldStatus = oldStatus,
            NewStatus = RepairRequestStatus.InProgress,
            ChangedBy = actorId
        });
        dbContext.Notifications.Add(new Notification
        {
            UserId = repairRequest.WarrantyCard.CustomerId,
            RepairRequestId = repairRequest.Id,
            Type = NotificationType.RepairStatusChanged,
            Title = "Phiếu sửa chữa được mở lại",
            Message = $"Phiếu #{repairRequest.Id} được chuyển lại sang InProgress. Lý do: {normalizedReason}",
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        });

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict<RepairRequestResponse>(
                "Repair request was changed by another user. Please reload.");
        }

        return ServiceResult<RepairRequestResponse>.Success(
            RepairRequestMapping.ToResponse(repairRequest));
    }

    public async Task<ServiceResult<RepairPartLineResponse>> AddPartAsync(
        int repairRequestId,
        AddRepairPartRequest request,
        int actorId,
        bool isTechnician,
        bool isManagerOrAdmin,
        CancellationToken cancellationToken)
    {
        if (request.Quantity < 1)
        {
            return Failure<RepairPartLineResponse>(
                ServiceErrorCode.Invalid,
                "Quantity must be at least 1.");
        }

        await using var transaction =
            await dbContext.Database.BeginTransactionAsync(cancellationToken);

        try
        {
            var repairRequest = await dbContext.RepairRequests
                .Include(candidate => candidate.WarrantyCard)
                .SingleOrDefaultAsync(
                    candidate => candidate.Id == repairRequestId,
                    cancellationToken);

            if (repairRequest is null)
            {
                return Failure<RepairPartLineResponse>(
                    ServiceErrorCode.NotFound,
                    "Repair request was not found.");
            }

            if (isTechnician &&
                repairRequest.TechnicianId != actorId &&
                !isManagerOrAdmin)
            {
                return Failure<RepairPartLineResponse>(
                    ServiceErrorCode.Forbidden,
                    "Technicians can only add parts to assigned requests.");
            }

            if (!CanEditParts(repairRequest.Status))
            {
                return Failure<RepairPartLineResponse>(
                    ServiceErrorCode.Invalid,
                    "Parts can only be changed while the request is Received or InProgress.");
            }

            if (await dbContext.Invoices.AnyAsync(
                invoice => invoice.RepairRequestId == repairRequestId,
                cancellationToken))
            {
                return Failure<RepairPartLineResponse>(
                    ServiceErrorCode.Conflict,
                    "Cannot change parts after an invoice has been issued.");
            }

            var part = await dbContext.Parts.SingleOrDefaultAsync(
                candidate => candidate.Id == request.PartId &&
                             candidate.IsActive,
                cancellationToken);

            if (part is null)
            {
                return Failure<RepairPartLineResponse>(
                    ServiceErrorCode.Invalid,
                    "Part not found or inactive.");
            }

            if (part.StockQuantity < request.Quantity)
            {
                return Failure<RepairPartLineResponse>(
                    ServiceErrorCode.Invalid,
                    "Insufficient stock.");
            }

            var line = await dbContext.RepairRequestParts
                .SingleOrDefaultAsync(
                    item => item.RepairRequestId == repairRequestId &&
                            item.PartId == part.Id,
                    cancellationToken);

            part.StockQuantity -= request.Quantity;
            part.RowVersion = Guid.NewGuid();

            if (line is null)
            {
                line = new RepairRequestPart
                {
                    RepairRequestId = repairRequestId,
                    PartId = part.Id,
                    Quantity = request.Quantity,
                    UnitPrice = part.UnitPrice
                };

                dbContext.RepairRequestParts.Add(line);
            }
            else
            {
                line.Quantity += request.Quantity;
            }

            repairRequest.UpdatedAt = DateTime.UtcNow;
            repairRequest.RowVersion = Guid.NewGuid();

            await dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            return ServiceResult<RepairPartLineResponse>.Success(
                new RepairPartLineResponse(
                    line.Id,
                    part.Id,
                    part.Code,
                    part.Name,
                    line.Quantity,
                    line.UnitPrice,
                    line.Quantity * line.UnitPrice,
                    line.AddedAt));
        }
        catch (DbUpdateConcurrencyException)
        {
            await transaction.RollbackAsync(cancellationToken);

            return Conflict<RepairPartLineResponse>(
                "Stock or repair request was changed by another user. Please reload and try again.");
        }
    }

    public async Task<ServiceResult<bool>> RemovePartAsync(
        int repairRequestId,
        int lineId,
        int actorId,
        bool isTechnician,
        bool isManagerOrAdmin,
        CancellationToken cancellationToken)
    {
        await using var transaction =
            await dbContext.Database.BeginTransactionAsync(cancellationToken);

        try
        {
            var repairRequest = await dbContext.RepairRequests
                .SingleOrDefaultAsync(
                    candidate => candidate.Id == repairRequestId,
                    cancellationToken);

            if (repairRequest is null)
            {
                return Failure<bool>(
                    ServiceErrorCode.NotFound,
                    "Repair request was not found.");
            }

            if (isTechnician &&
                repairRequest.TechnicianId != actorId &&
                !isManagerOrAdmin)
            {
                return Failure<bool>(
                    ServiceErrorCode.Forbidden,
                    "Technicians can only remove parts from assigned requests.");
            }

            if (!CanEditParts(repairRequest.Status))
            {
                return Failure<bool>(
                    ServiceErrorCode.Invalid,
                    "Cannot remove parts from a completed, returned, or cancelled request.");
            }

            if (await dbContext.Invoices.AnyAsync(
                invoice => invoice.RepairRequestId == repairRequestId,
                cancellationToken))
            {
                return Failure<bool>(
                    ServiceErrorCode.Conflict,
                    "Cannot remove parts after an invoice has been issued.");
            }

            var line = await dbContext.RepairRequestParts
                .Include(item => item.Part)
                .SingleOrDefaultAsync(
                    item => item.Id == lineId &&
                            item.RepairRequestId == repairRequestId,
                    cancellationToken);

            if (line is null)
            {
                return Failure<bool>(
                    ServiceErrorCode.NotFound,
                    "Repair part line was not found.");
            }

            line.Part.StockQuantity += line.Quantity;
            line.Part.RowVersion = Guid.NewGuid();

            repairRequest.UpdatedAt = DateTime.UtcNow;
            repairRequest.RowVersion = Guid.NewGuid();

            dbContext.RepairRequestParts.Remove(line);

            await dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            return ServiceResult<bool>.Success(true);
        }
        catch (DbUpdateConcurrencyException)
        {
            await transaction.RollbackAsync(cancellationToken);

            return Conflict<bool>(
                "Stock or repair request was changed by another user. Please reload and try again.");
        }
    }

    public async Task<ServiceResult<RepairRequestResponse>> CancelAsync(
        int repairRequestId,
        int actorId,
        CancellationToken cancellationToken)
    {
        await using var transaction =
            await dbContext.Database.BeginTransactionAsync(cancellationToken);

        try
        {
            var repairRequest = await dbContext.RepairRequests
                .Include(request => request.WarrantyCard)
                    .ThenInclude(card => card.Customer)
                .Include(r => r.WarrantyCard).ThenInclude(c => c.Product)
                .Include(r => r.ServiceCenter)
                .Include(r => r.Feedback).Include(r => r.Invoice)
                .Include(request => request.Technician)
                .Include(request => request.StatusHistory)
                .Include(request => request.Parts)
                    .ThenInclude(line => line.Part)
                .SingleOrDefaultAsync(
                    request => request.Id == repairRequestId,
                    cancellationToken);

            if (repairRequest is null)
            {
                return Failure<RepairRequestResponse>(
                    ServiceErrorCode.NotFound,
                    "Repair request was not found.");
            }

            // Chỉ cho phép hủy khi phiếu chưa hoàn tất sửa chữa.
            // Completed/Returned là trạng thái đã hoàn tất nghiệp vụ.
            if (repairRequest.Status is not (
                RepairRequestStatus.Received or
                RepairRequestStatus.InProgress))
            {
                return Failure<RepairRequestResponse>(
                    ServiceErrorCode.Invalid,
                    "Only Received or InProgress repair requests can be cancelled.");
            }

            // Hủy phiếu lần thứ hai không hoàn kho thêm lần nữa.
            if (repairRequest.Status == RepairRequestStatus.Cancelled)
            {
                return ServiceResult<RepairRequestResponse>.Success(
                    RepairRequestMapping.ToResponse(repairRequest));
            }

            // Không hủy phiếu đã lập hóa đơn để tránh lệch công nợ.
            if (await dbContext.Invoices.AnyAsync(
                invoice => invoice.RepairRequestId == repairRequestId,
                cancellationToken))
            {
                return Failure<RepairRequestResponse>(
                    ServiceErrorCode.Conflict,
                    "Cannot cancel a repair request after an invoice has been issued.");
            }

            var oldStatus = repairRequest.Status;

            // Hoàn lại tất cả linh kiện đã xuất cho phiếu.
            foreach (var line in repairRequest.Parts)
            {
                line.Part.StockQuantity += line.Quantity;
                line.Part.RowVersion = Guid.NewGuid();
            }

            repairRequest.Status = RepairRequestStatus.Cancelled;
            repairRequest.UpdatedAt = DateTime.UtcNow;
            repairRequest.RowVersion = Guid.NewGuid();

            repairRequest.StatusHistory.Add(new RepairRequestStatusHistory
            {
                OldStatus = oldStatus,
                NewStatus = RepairRequestStatus.Cancelled,
                ChangedBy = actorId
            });

            dbContext.Notifications.Add(new Notification
            {
                UserId = repairRequest.WarrantyCard.CustomerId,
                RepairRequestId = repairRequest.Id,
                Type = NotificationType.RepairStatusChanged,
                Title = "Phiếu sửa chữa đã bị hủy",
                Message = $"Phiếu sửa chữa #{repairRequest.Id} đã được hủy.",
                IsRead = false,
                CreatedAt = DateTime.UtcNow
            });

            await dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            return ServiceResult<RepairRequestResponse>.Success(
                RepairRequestMapping.ToResponse(repairRequest));
        }
        catch (DbUpdateConcurrencyException)
        {
            await transaction.RollbackAsync(cancellationToken);

            return Conflict<RepairRequestResponse>(
                "Repair request or stock was changed by another user. Please reload and try again.");
        }
    }

    private static bool CanEditParts(RepairRequestStatus status)
    {
        return status is
            RepairRequestStatus.Received or
            RepairRequestStatus.InProgress;
    }

    private IQueryable<RepairRequest> GetRequestQuery(bool tracking = false)
    {
        var query = dbContext.RepairRequests.AsQueryable();

        if (!tracking)
            query = query.AsNoTracking();

        return query
            .Include(request => request.WarrantyCard)
                .ThenInclude(card => card.Customer)
                .Include(r => r.WarrantyCard).ThenInclude(c => c.Product)
                .Include(r => r.ServiceCenter)
                .Include(r => r.Feedback).Include(r => r.Invoice)
            .Include(request => request.Technician)
            .Include(request => request.StatusHistory
                .OrderBy(history => history.ChangedAt));
    }

    private static ServiceResult<T> Failure<T>(
        ServiceErrorCode code,
        string message)
    {
        return ServiceResult<T>.Failure(code, message);
    }

    private static ServiceResult<T> Conflict<T>(string message)
    {
        return ServiceResult<T>.Failure(
            ServiceErrorCode.Conflict,
            message);
    }
}

internal static class RepairRequestMapping
{
    public static RepairRequestResponse ToResponse(RepairRequest request) => new(
        request.Id,
        request.WarrantyCardId,
        request.WarrantyCard.CustomerId,
        request.WarrantyCard.Customer.FullName,
        request.ReceptionistId,
        request.TechnicianId,
        request.Technician?.FullName,
        request.Description,
        request.Status,
        request.CreatedAt,
        request.UpdatedAt,
        request.StatusHistory
            .OrderBy(history => history.ChangedAt)
            .Select(history => new RepairStatusHistoryResponse(
                history.Id,
                history.OldStatus,
                history.NewStatus,
                history.ChangedBy,
                history.ChangedAt))
            .ToList(),
        request.WarrantyCard.Product?.Name,
        request.ServiceCenterId,
        request.ServiceCenter?.Name,
        request.WarrantyCard.Product?.IsRepairOnly ?? false,
        request.IsChargeable,
        request.LaborCost,
        request.Feedback is not null,
        request.Invoice is not null);
}
