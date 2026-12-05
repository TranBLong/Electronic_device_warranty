
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Warranty.Constants;
using Warranty.Data;
using Warranty.Dtos;
using Warranty.Enums;
using Warranty.Models;
using Warranty.Services;

namespace Warranty.Controllers;

[ApiController]
[Authorize]
[Route("api/feedbacks")]
public sealed class FeedbacksController(AppDbContext db) : ControllerBase
{
    /// <summary>Lists customer feedback with pagination.</summary>
    [HttpGet]
    [Authorize(Policy = Policies.AdminOrManager)]
    public async Task<ActionResult<PagedResult<FeedbackResponse>>> GetAll(
        [FromQuery] QueryParameters query,
        CancellationToken ct)
    {
        var feedbackQuery = db.Feedbacks
            .AsNoTracking()
            .Include(f => f.Customer);

        var totalCount = await feedbackQuery.CountAsync(ct);

        var items = await feedbackQuery
            .OrderByDescending(f => f.CreatedAt)
            .Skip(query.Skip)
            .Take(query.Take)
            .Select(f => new FeedbackResponse(
                f.Id,
                f.RepairRequestId,
                f.CustomerId,
                f.Customer.FullName,
                f.Rating,
                f.Comment,
                f.CreatedAt))
            .ToListAsync(ct);

        var result = PagedResult<FeedbackResponse>.Create(
            items,
            query.PageNumber,
            query.Take,
            totalCount
        );

        return Ok(result);
    }

    /// <summary>Gets feedback for a repair request.</summary>
    [HttpGet("by-repair/{repairRequestId:int}")]
    public async Task<ActionResult<FeedbackResponse>> GetByRepair(
        int repairRequestId,
        CancellationToken ct)
    {
        // 1. Kiểm tra vai trò quản trị và nhân viên.
        var isAuthorizedStaff = User.IsInAnyRole(
            Roles.Admin,
            Roles.Manager,
            Roles.Receptionist
        );

        var isCustomer = User.IsInRole(Roles.Customer);
        var isTechnician = User.IsInRole(Roles.Technician);

        // Không cho phép những vai trò không được hỗ trợ.
        if (!isAuthorizedStaff && !isCustomer && !isTechnician)
            return Forbid();

        // 2. Lấy thông tin phiếu sửa chữa.
        var repairRequest = await db.RepairRequests
            .AsNoTracking()
            .Include(r => r.WarrantyCard)
            .SingleOrDefaultAsync(
                r => r.Id == repairRequestId,
                ct
            );

        if (repairRequest is null)
            return NotFound();

        // 3. Kiểm tra quyền sở hữu.
        if (!isAuthorizedStaff)
        {
            if (!User.TryGetUserId(out var userId))
                return Unauthorized();

            // Customer chỉ được xem phiếu sửa chữa của mình.
            if (isCustomer &&
                repairRequest.WarrantyCard.CustomerId != userId)
            {
                return Forbid();
            }

            // Technician chỉ được xem phiếu được giao cho mình.
            if (isTechnician &&
                repairRequest.TechnicianId != userId)
            {
                return Forbid();
            }
        }

        // 4. Chỉ sau khi xác thực quyền mới lấy dữ liệu Feedback.
        var feedback = await db.Feedbacks
            .AsNoTracking()
            .Include(f => f.Customer)
            .SingleOrDefaultAsync(
                f => f.RepairRequestId == repairRequestId,
                ct
            );

        if (feedback is null)
            return NotFound();

        return Ok(new FeedbackResponse(
            feedback.Id,
            feedback.RepairRequestId,
            feedback.CustomerId,
            feedback.Customer.FullName,
            feedback.Rating,
            feedback.Comment,
            feedback.CreatedAt
        ));
    }

    /// <summary>Submits customer feedback for a completed repair request.</summary>
    [HttpPost]
    [Authorize(Roles = Roles.Customer)]
    public async Task<ActionResult<FeedbackResponse>> Create(
        [FromBody] CreateFeedbackRequest req,
        CancellationToken ct)
    {
        if (!User.TryGetUserId(out var uid))
            return Unauthorized();

        if (req.Rating is < 1 or > 5)
            return BadRequest(new ProblemDetails
            {
                Title = "Rating must be 1–5."
            });

        var rr = await db.RepairRequests
            .Include(r => r.WarrantyCard)
            .SingleOrDefaultAsync(
                r => r.Id == req.RepairRequestId,
                ct
            );

        if (rr is null)
            return NotFound();

        if (rr.WarrantyCard.CustomerId != uid)
            return Forbid();

        if (rr.Status is not (
            RepairRequestStatus.Completed or
            RepairRequestStatus.Returned))
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Chỉ đánh giá khi phiếu đã hoàn tất / trả máy."
            });
        }

        if (await db.Feedbacks.AnyAsync(
            f => f.RepairRequestId == req.RepairRequestId,
            ct))
        {
            return Conflict(new ProblemDetails
            {
                Title = "Already submitted feedback."
            });
        }

        var feedback = new Feedback
        {
            RepairRequestId = req.RepairRequestId,
            CustomerId = uid,
            Rating = req.Rating,
            Comment = req.Comment?.Trim(),
            CreatedAt = DateTime.UtcNow
        };

        db.Feedbacks.Add(feedback);
        await db.SaveChangesAsync(ct);

        var me = await db.Users
            .AsNoTracking()
            .SingleAsync(u => u.Id == uid, ct);

        return CreatedAtAction(
            nameof(GetByRepair),
            new { repairRequestId = feedback.RepairRequestId },
            new FeedbackResponse(
                feedback.Id,
                feedback.RepairRequestId,
                feedback.CustomerId,
                me.FullName,
                feedback.Rating,
                feedback.Comment,
                feedback.CreatedAt
            )
        );
    }
}

public sealed class CreateFeedbackRequest
{
    public int RepairRequestId { get; init; }
    public int Rating { get; init; }
    public string? Comment { get; init; }
}

public sealed record FeedbackResponse(
    int Id,
    int RepairRequestId,
    int CustomerId,
    string CustomerName,
    int Rating,
    string? Comment,
    DateTime CreatedAt
);
