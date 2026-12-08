using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Warranty.Data;
using Warranty.Dtos;
using Warranty.Enums;
using Warranty.Models;
using Warranty.Services;

namespace Warranty.Controllers;

[ApiController]
[Authorize]
[Route("api/repair-requests")]
public sealed class RepairRequestsController(
    AppDbContext dbContext,
    IRepairRequestService repairRequestService,
    RepairRequestAttachmentService attachmentService) : ControllerBase
{
    /// <summary>Lists repair requests visible to the current user.</summary>
    [HttpGet]
    public async Task<ActionResult<PagedResult<RepairRequestResponse>>> GetAll(
        [FromQuery] QueryParameters query,
        [FromQuery] string? status,
        CancellationToken cancellationToken,
        [FromQuery] int? serviceCenterId = null)
    {
        var requests = GetRequestQuery();

        if (User.IsInRole(nameof(UserRole.Customer)))
        {
            if (!User.TryGetUserId(out var customerId)) return Unauthorized();
            requests = requests.Where(request => request.WarrantyCard.CustomerId == customerId);
        }
        else if (User.IsInRole(nameof(UserRole.Technician)))
        {
            if (!User.TryGetUserId(out var technicianId)) return Unauthorized();
            requests = requests.Where(request => request.TechnicianId == technicianId);
        }
        else if (!User.IsInAnyRole(
                     nameof(UserRole.Admin),
                     nameof(UserRole.Manager),
                     nameof(UserRole.Receptionist)))
        {
            return Forbid();
        }

        if (serviceCenterId.HasValue)
            requests = requests.Where(r => r.ServiceCenterId == serviceCenterId);

        if (!string.IsNullOrWhiteSpace(status) &&
            Enum.TryParse<RepairRequestStatus>(status, true, out var statusFilter))
        {
            requests = requests.Where(r => r.Status == statusFilter);
        }

        if (query.NormalizedKeyword is { } term)
        {
            requests = requests.Where(r =>
                r.Description.ToLower().Contains(term) ||
                r.WarrantyCard.Product.Name.ToLower().Contains(term) ||
                r.WarrantyCard.Customer.FullName.ToLower().Contains(term) ||
                (r.Technician != null && r.Technician.FullName.ToLower().Contains(term)));
        }

        requests = (query.SortBy?.ToLowerInvariant()) switch
        {
            "status" => query.IsDescending
                ? requests.OrderByDescending(r => r.Status).ThenByDescending(r => r.Id)
                : requests.OrderBy(r => r.Status).ThenBy(r => r.Id),
            "customer" or "customername" => query.IsDescending
                ? requests.OrderByDescending(r => r.WarrantyCard.Customer.FullName).ThenByDescending(r => r.Id)
                : requests.OrderBy(r => r.WarrantyCard.Customer.FullName).ThenBy(r => r.Id),
            "description" => query.IsDescending
                ? requests.OrderByDescending(r => r.Description).ThenByDescending(r => r.Id)
                : requests.OrderBy(r => r.Description).ThenBy(r => r.Id),
            "product" or "productname" or "device" => query.IsDescending
                ? requests.OrderByDescending(r => r.WarrantyCard.Product.Name).ThenByDescending(r => r.Id)
                : requests.OrderBy(r => r.WarrantyCard.Product.Name).ThenBy(r => r.Id),
            "servicecenter" or "servicecentername" => query.IsDescending
                ? requests.OrderByDescending(r => r.ServiceCenter!.Name).ThenByDescending(r => r.Id)
                : requests.OrderBy(r => r.ServiceCenter!.Name).ThenBy(r => r.Id),
            "technician" or "technicianname" => query.IsDescending
                ? requests.OrderByDescending(r => r.Technician!.FullName).ThenByDescending(r => r.Id)
                : requests.OrderBy(r => r.Technician!.FullName).ThenBy(r => r.Id),
            "updated" or "updatedat" => query.IsDescending
                ? requests.OrderByDescending(r => r.UpdatedAt).ThenByDescending(r => r.Id)
                : requests.OrderBy(r => r.UpdatedAt).ThenBy(r => r.Id),
            "id" => query.IsDescending ? requests.OrderByDescending(r => r.Id) : requests.OrderBy(r => r.Id),
            _ => query.IsDescending
                ? requests.OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id)
                : requests.OrderBy(r => r.CreatedAt).ThenBy(r => r.Id)
        };

        var total = await requests.CountAsync(cancellationToken);
        var items = await requests
            .Skip(query.Skip)
            .Take(query.Take)
            .ToListAsync(cancellationToken);
        return Ok(PagedResult<RepairRequestResponse>.Create(items.Select(RepairRequestMapping.ToResponse).ToList(), query.PageNumber, query.Take, total));
    }

    /// <summary>Gets a repair request by ID.</summary>
    [HttpGet("{id:int}")]
    public async Task<ActionResult<RepairRequestResponse>> GetById(int id, CancellationToken cancellationToken)
    {
        var request = await GetRequestQuery()
            .SingleOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (request is null) return NotFound();

        if (!CanView(request)) return Forbid();
        return Ok(RepairRequestMapping.ToResponse(request));
    }

    /// <summary>Creates a repair request for an eligible warranty card.</summary>
    [HttpPost]
    public async Task<ActionResult<RepairRequestResponse>> Create(
        CreateRepairRequest request,
        CancellationToken cancellationToken)
    {
        var isCustomer = User.IsInRole(nameof(UserRole.Customer));
        var isStaff = User.IsInAnyRole(
            nameof(UserRole.Admin),
            nameof(UserRole.Manager),
            nameof(UserRole.Receptionist));
        if (!isCustomer && !isStaff) return Forbid();

        if (!User.TryGetUserId(out var actorId)) return Unauthorized();

        var result = await repairRequestService.CreateAsync(
            request,
            actorId,
            isCustomer,
            User.IsInRole(nameof(UserRole.Receptionist)),
            cancellationToken);
        if (!result.IsSuccess) return ServiceError<RepairRequestResponse>(result);

        return CreatedAtAction(nameof(GetById), new { id = result.Value!.Id }, result.Value);
    }

    /// <summary>Assigns a technician to a repair request.</summary>
    [Authorize(Roles = "Admin,Manager,Receptionist")]
    [HttpGet("{id:int}/technician-candidates")]
    public async Task<ActionResult<IReadOnlyList<TechnicianPerformanceResponse>>> GetTechnicianCandidates(int id, CancellationToken ct)
    {
        var request = await dbContext.RepairRequests.AsNoTracking().SingleOrDefaultAsync(r => r.Id == id, ct);
        if (request is null) return NotFound();
        return Ok(await TechnicianPerformanceService.GetAsync(dbContext, request.ServiceCenterId, ct));
    }

    /// <summary>Assigns a technician to a repair request.</summary>
    [Authorize(Roles = "Admin,Manager,Receptionist")]
    [HttpPut("{id:int}/technician")]
    public async Task<ActionResult<RepairRequestResponse>> AssignTechnician(
        int id,
        AssignTechnicianRequest request,
        CancellationToken cancellationToken)
    {
        var result = await repairRequestService.AssignTechnicianAsync(id, request.TechnicianId, cancellationToken);
        return result.IsSuccess ? Ok(result.Value) : ServiceError<RepairRequestResponse>(result);
    }

    /// <summary>
    /// Technician cập nhật status job được gán; Admin/Manager cũng được phép override.
    /// </summary>
    /// <summary>Changes the repair request status.</summary>
    [Authorize(Roles = "Admin,Manager,Receptionist,Technician")]
    [HttpPut("{id:int}/status")]
    public async Task<ActionResult<RepairRequestResponse>> ChangeStatus(
        int id,
        ChangeRepairStatusRequest request,
        CancellationToken cancellationToken)
    {
        var isTech = User.IsInRole(nameof(UserRole.Technician));
        var isReceptionist = User.IsInRole(nameof(UserRole.Receptionist));
        var isManagerOrAdmin = User.IsInAnyRole(nameof(UserRole.Admin), nameof(UserRole.Manager));
        if (!isTech && !isReceptionist && !isManagerOrAdmin)
        {
            return Forbid();
        }

        // Receptionist chỉ được xác nhận đã bàn giao thiết bị.
        // Từ chối trực tiếp ở controller để trả HTTP 403 thay vì lỗi nghiệp vụ 400.
        if (isReceptionist && request.Status != RepairRequestStatus.Returned)
        {
            return Forbid();
        }

        if (!User.TryGetUserId(out var actorId)) return Unauthorized();

        var result = await repairRequestService.ChangeStatusAsync(
            id, request, actorId, isTech, isManagerOrAdmin, cancellationToken, isReceptionist);
        return result.IsSuccess ? Ok(result.Value) : ServiceError<RepairRequestResponse>(result);
    }

    /// <summary>Reopens a Completed repair request when more repair work or parts are required.</summary>
    [Authorize(Roles = "Admin,Manager")]
    [HttpPost("{id:int}/reopen")]
    public async Task<ActionResult<RepairRequestResponse>> Reopen(
        int id, ReopenRepairRequestBody request, CancellationToken cancellationToken)
    {
        if (!User.TryGetUserId(out var actorId)) return Unauthorized();
        var result = await repairRequestService.ReopenAsync(
            id, request.Reason, actorId, cancellationToken);
        return result.IsSuccess ? Ok(result.Value) : ServiceError<RepairRequestResponse>(result);
    }

    /// <summary>Sets chargeable flag and labor cost before an invoice is created.</summary>
    [Authorize(Roles = "Admin,Manager,Receptionist")]
    [HttpPut("{id:int}/billing")]
    public async Task<ActionResult<RepairBillingResponse>> UpdateBilling(
        int id,
        UpdateRepairBillingRequest request,
        CancellationToken cancellationToken)
    {
        if (request.LaborCost < 0)
        {
            return BadRequest(new ProblemDetails { Title = "Labor cost cannot be negative." });
        }

        var repairRequest = await dbContext.RepairRequests
            .SingleOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (repairRequest is null)
        {
            return NotFound();
        }

        if (repairRequest.Status == RepairRequestStatus.Cancelled)
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Cannot set billing on a cancelled repair request."
            });
        }

        if (await dbContext.Invoices.AnyAsync(invoice => invoice.RepairRequestId == id, cancellationToken))
        {
            return Conflict(new ProblemDetails
            {
                Title = "Billing cannot be changed after an invoice has been created."
            });
        }

        repairRequest.IsChargeable = request.IsChargeable;
        repairRequest.LaborCost = request.LaborCost;
        repairRequest.UpdatedAt = DateTime.UtcNow;
        repairRequest.RowVersion = Guid.NewGuid();

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(new ProblemDetails
            {
                Title = "This repair request has been modified by another user. Please reload and try again.",
                Status = StatusCodes.Status409Conflict
            });
        }

        return Ok(new RepairBillingResponse(
            repairRequest.Id,
            repairRequest.IsChargeable,
            repairRequest.LaborCost));
    }

    /// <summary>Updates a repair request.</summary>
    [Authorize(Roles = "Admin,Manager,Receptionist")]
    [HttpPut("{id:int}")]
    public async Task<ActionResult<RepairRequestResponse>> Update(
        int id,
        UpdateRepairRequestBody request,
        CancellationToken cancellationToken)
    {
        var repairRequest = await GetRequestQuery(tracking: true)
            .SingleOrDefaultAsync(
                r => r.Id == id,
                cancellationToken);

        if (repairRequest is null)
            return NotFound();

        if (repairRequest.Status is
            RepairRequestStatus.Completed or
            RepairRequestStatus.Returned or
            RepairRequestStatus.Cancelled)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Description cannot be changed after the repair request has been completed or closed.",
                Status = StatusCodes.Status409Conflict
            });
        }

        if (!string.IsNullOrWhiteSpace(request.Description))
        {
            repairRequest.Description = request.Description.Trim();
        }

        repairRequest.UpdatedAt = DateTime.UtcNow;

        // Tạo RowVersion mới để phát hiện cập nhật đồng thời.
        repairRequest.RowVersion = Guid.NewGuid();

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);

            return Ok(
                RepairRequestMapping.ToResponse(repairRequest)
            );
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(new ProblemDetails
            {
                Title = "This repair request has been modified by another user. Please reload and try again.",
                Status = StatusCodes.Status409Conflict
            });
        }
    }

    /// <summary>Cancels a repair request and restores its part stock.</summary>
    [Authorize(Roles = "Admin,Manager,Receptionist")]
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Cancel(
        int id,
        CancellationToken cancellationToken)
    {
        if (!User.TryGetUserId(out var actorId))
            return Unauthorized();

        var result = await repairRequestService.CancelAsync(
            id,
            actorId,
            cancellationToken);

        if (!result.IsSuccess)
            return ServiceError<RepairRequestResponse>(result).Result!;

        return NoContent();
    }


    /// <summary>Lists parts used for a repair request.</summary>
    [HttpGet("{id:int}/parts")]
    public async Task<ActionResult<IReadOnlyList<RepairPartLineResponse>>> GetParts(int id, CancellationToken cancellationToken)
    {
        var request = await dbContext.RepairRequests.AsNoTracking()
            .Include(r => r.WarrantyCard)
            .SingleOrDefaultAsync(r => r.Id == id, cancellationToken);
        if (request is null) return NotFound();
        if (!CanView(request)) return Forbid();

        var lines = await dbContext.RepairRequestParts.AsNoTracking()
            .Include(x => x.Part)
            .Where(x => x.RepairRequestId == id)
            .OrderBy(x => x.AddedAt)
            .Select(x => new RepairPartLineResponse(
                x.Id, x.PartId, x.Part.Code, x.Part.Name, x.Quantity, x.UnitPrice, x.Quantity * x.UnitPrice, x.AddedAt))
            .ToListAsync(cancellationToken);
        return Ok(lines);
    }

    /// <summary>Adds a part to a repair request.</summary>
    [Authorize(Roles = "Admin,Manager,Technician")]
    [HttpPost("{id:int}/parts")]
    public async Task<ActionResult<RepairPartLineResponse>> AddPart(
        int id,
        AddRepairPartRequest body,
        CancellationToken cancellationToken)
    {
        if (!User.TryGetUserId(out var actorId)) return Unauthorized();

        var isTech = User.IsInRole(nameof(UserRole.Technician));
        var isManagerOrAdmin = User.IsInAnyRole(nameof(UserRole.Admin), nameof(UserRole.Manager));
        var result = await repairRequestService.AddPartAsync(
            id, body, actorId, isTech, isManagerOrAdmin, cancellationToken);
        return result.IsSuccess ? Ok(result.Value) : ServiceError<RepairPartLineResponse>(result);
    }

    /// <summary>Removes a part and restores its stock.</summary>
    [Authorize(Roles = "Admin,Manager,Technician")]
    [HttpDelete("{id:int}/parts/{lineId:int}")]
    public async Task<IActionResult> RemovePart(
        int id,
        int lineId,
        CancellationToken cancellationToken)
    {
        if (!User.TryGetUserId(out var actorId))
            return Unauthorized();

        var isTechnician = User.IsInRole(nameof(UserRole.Technician));

        var isManagerOrAdmin = User.IsInAnyRole(
            nameof(UserRole.Admin),
            nameof(UserRole.Manager));

        var result = await repairRequestService.RemovePartAsync(
            id,
            lineId,
            actorId,
            isTechnician,
            isManagerOrAdmin,
            cancellationToken);

        if (!result.IsSuccess)
            return ServiceError<bool>(result).Result!;

        return NoContent();
    }

    /// <summary>Uploads an attachment to a repair request.</summary>
    [HttpPost("{id:int}/attachments")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(110 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 110 * 1024 * 1024)]
    public async Task<ActionResult<IReadOnlyList<RepairRequestAttachmentResponse>>> UploadAttachment(
        int id,
        [FromForm] IFormFile[] files,
        CancellationToken cancellationToken)
    {
        var request = await GetRequestQuery()
            .SingleOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (request is null) return NotFound();
        if (!CanView(request)) return Forbid();
        if (!User.TryGetUserId(out var uploadedById)) return Unauthorized();
        if (files is null || files.Length == 0 || files.Length > 10)
            return BadRequest(new ProblemDetails { Title = "Chọn từ 1 đến 10 tệp mỗi lần tải lên." });

        var attachments = new List<RepairRequestAttachment>();
        try
        {
            foreach (var file in files)
            {
                attachments.Add(await attachmentService.SaveAsync(id, uploadedById, file, cancellationToken));
            }
        }
        catch (FileValidationException exception)
        {
            foreach (var saved in attachments)
            {
                attachmentService.DeleteIfExists(saved.FilePath);
                dbContext.RepairRequestAttachments.Remove(saved);
            }
            await dbContext.SaveChangesAsync(cancellationToken);
            return BadRequest(new ProblemDetails
            {
                Title = "Attachment file is invalid.",
                Detail = exception.Message,
                Status = StatusCodes.Status400BadRequest
            });
        }

        return Ok(attachments.Select(ToAttachmentResponse).ToList());
    }

    /// <summary>Lists attachments for a repair request.</summary>
    [HttpGet("{id:int}/attachments")]
    public async Task<ActionResult<IReadOnlyList<RepairRequestAttachmentResponse>>> GetAttachments(
        int id,
        CancellationToken cancellationToken)
    {
        var request = await GetRequestQuery()
            .SingleOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (request is null) return NotFound();
        if (!CanView(request)) return Forbid();

        var attachments = await dbContext.RepairRequestAttachments.AsNoTracking()
            .Where(attachment => attachment.RepairRequestId == id)
            .OrderBy(attachment => attachment.UploadedAt)
            .ToListAsync(cancellationToken);
        return Ok(attachments.Select(ToAttachmentResponse).ToList());
    }

    /// <summary>Downloads a repair request attachment.</summary>
    [HttpGet("{id:int}/attachments/{attachmentId:int}/download")]
    public async Task<IActionResult> DownloadAttachment(
        int id,
        int attachmentId,
        CancellationToken cancellationToken)
    {
        var request = await GetRequestQuery()
            .SingleOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (request is null) return NotFound();
        if (!CanView(request)) return Forbid();

        var attachment = await dbContext.RepairRequestAttachments.AsNoTracking()
            .SingleOrDefaultAsync(
                candidate => candidate.Id == attachmentId && candidate.RepairRequestId == id,
                cancellationToken);
        if (attachment is null) return NotFound();

        var physicalPath = attachmentService.GetPhysicalPath(attachment.FilePath);
        if (!System.IO.File.Exists(physicalPath)) return NotFound();
        return PhysicalFile(physicalPath, attachment.ContentType, attachment.FileName);
    }

    /// <summary>Deletes an attachment uploaded by the current user or a manager.</summary>
    [HttpDelete("{id:int}/attachments/{attachmentId:int}")]
    public async Task<IActionResult> DeleteAttachment(
        int id,
        int attachmentId,
        CancellationToken cancellationToken)
    {
        var request = await GetRequestQuery()
            .SingleOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (request is null) return NotFound();
        if (!CanView(request)) return Forbid();
        if (!User.TryGetUserId(out var userId)) return Unauthorized();

        var attachment = await dbContext.RepairRequestAttachments
            .SingleOrDefaultAsync(
                candidate => candidate.Id == attachmentId && candidate.RepairRequestId == id,
                cancellationToken);
        if (attachment is null) return NotFound();

        var canDeleteAnyAttachment = User.IsInAnyRole(
            nameof(UserRole.Admin), nameof(UserRole.Manager), nameof(UserRole.Receptionist));
        if (!canDeleteAnyAttachment && attachment.UploadedById != userId) return Forbid();

        dbContext.RepairRequestAttachments.Remove(attachment);
        await dbContext.SaveChangesAsync(cancellationToken);
        attachmentService.DeleteIfExists(attachment.FilePath);
        return NoContent();
    }

    private bool CanView(RepairRequest request)
    {
        if (User.IsInAnyRole(nameof(UserRole.Admin), nameof(UserRole.Manager), nameof(UserRole.Receptionist)))
            return true;

        if (!User.TryGetUserId(out var userId)) return false;

        if (User.IsInRole(nameof(UserRole.Customer)))
            return request.WarrantyCard.CustomerId == userId;

        if (User.IsInRole(nameof(UserRole.Technician)))
            return request.TechnicianId == userId;

        return false;
    }

    private IQueryable<RepairRequest> GetRequestQuery(bool tracking = false)
    {
        var query = dbContext.RepairRequests.AsQueryable();
        if (!tracking) query = query.AsNoTracking();

        return query.Include(request => request.WarrantyCard)
            .ThenInclude(card => card.Customer)
            .Include(request => request.WarrantyCard).ThenInclude(card => card.Product)
            .Include(request => request.ServiceCenter)
            .Include(request => request.Feedback).Include(request => request.Invoice)
            .Include(request => request.Technician)
            .Include(request => request.ServiceCenter)
            .Include(request => request.StatusHistory.OrderBy(history => history.ChangedAt));
    }

    private ActionResult<T> ServiceError<T>(ServiceResult<T> result) =>
        result.ErrorCode switch
        {
            ServiceErrorCode.NotFound => NotFound(),
            ServiceErrorCode.Forbidden => Forbid(),
            ServiceErrorCode.Invalid => BadRequest(
                new ProblemDetails { Title = result.ErrorMessage }),
            ServiceErrorCode.Conflict => Conflict(
                new ProblemDetails { Title = result.ErrorMessage }),
            _ => throw new InvalidOperationException(
                "A successful result cannot be mapped to an error response.")
        };

    private RepairRequestAttachmentResponse ToAttachmentResponse(RepairRequestAttachment attachment) => new(
        attachment.Id,
        attachment.FileName,
        attachment.ContentType,
        attachment.FileSize,
        attachment.UploadedAt,
        attachment.UploadedById,
        System.IO.File.Exists(attachmentService.GetPhysicalPath(attachment.FilePath)));
}

public sealed class UpdateRepairRequestBody
{
    [System.ComponentModel.DataAnnotations.StringLength(4000)]
    public string? Description { get; init; }
}

public sealed class ReopenRepairRequestBody
{
    [System.ComponentModel.DataAnnotations.Required]
    [System.ComponentModel.DataAnnotations.StringLength(1000, MinimumLength = 5)]
    public required string Reason { get; init; }
}
