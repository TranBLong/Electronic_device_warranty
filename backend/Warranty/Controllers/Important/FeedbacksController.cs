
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

        var sortedQuery = (query.SortBy?.ToLowerInvariant()) switch
        {
            "repairrequestid" => query.IsDescending
                ? feedbackQuery.OrderByDescending(f => f.RepairRequestId)
                : feedbackQuery.OrderBy(f => f.RepairRequestId),
            "customername" => query.IsDescending
                ? feedbackQuery.OrderByDescending(f => f.Customer.FullName)
                : feedbackQuery.OrderBy(f => f.Customer.FullName),
            "rating" => query.IsDescending
                ? feedbackQuery.OrderByDescending(f => f.Rating)
                : feedbackQuery.OrderBy(f => f.Rating),
            "comment" => query.IsDescending
                ? feedbackQuery.OrderByDescending(f => f.Comment)
                : feedbackQuery.OrderBy(f => f.Comment),
            _ => query.IsDescending
                ? feedbackQuery.OrderByDescending(f => f.CreatedAt)
                : feedbackQuery.OrderBy(f => f.CreatedAt)
        };

        var items = await sortedQuery
            .ThenByDescending(f => f.Id)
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

        return Ok(PagedResult<FeedbackResponse>.Create(
            items, query.PageNumber, query.Take, totalCount));
    }

    [HttpGet("by-repair/{repairRequestId:int}")]
    public async Task<ActionResult<FeedbackResponse>> GetByRepair(
        int repairRequestId,
        CancellationToken ct)
    {
        var isAuthorizedStaff = User.IsInAnyRole(
            Roles.Admin,
            Roles.Manager,
            Roles.Receptionist);

        var isCustomer = User.IsInRole(Roles.Customer);
        var isTechnician = User.IsInRole(Roles.Technician);

        if (!isAuthorizedStaff && !isCustomer && !isTechnician)
            return Forbid();

        var repairRequest = await db.RepairRequests
            .AsNoTracking()
            .Include(r => r.WarrantyCard)
            .SingleOrDefaultAsync(r => r.Id == repairRequestId, ct);

        if (repairRequest is null)
            return NotFound();

        if (!isAuthorizedStaff)
        {
            if (!User.TryGetUserId(out var userId))
                return Unauthorized();

            if (isCustomer &&
                repairRequest.WarrantyCard.CustomerId != userId)
                return Forbid();

            if (isTechnician &&
                repairRequest.TechnicianId != userId)
                return Forbid();
        }

        var feedback = await db.Feedbacks
            .AsNoTracking()
            .Include(f => f.Customer)
            .SingleOrDefaultAsync(
                f => f.RepairRequestId == repairRequestId, ct);

        if (feedback is null)
            return NotFound();

        return Ok(ToResponse(feedback));
    }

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
                r => r.Id == req.RepairRequestId, ct);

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
                Title = "Chỉ đánh giá khi phiếu đã hoàn tất hoặc trả máy."
            });
        }

        if (await db.Feedbacks.AnyAsync(
            f => f.RepairRequestId == req.RepairRequestId, ct))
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

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (
            ex.InnerException is Microsoft.Data.SqlClient.SqlException
            {
                Number: 2601 or 2627
            })
        {
            return Conflict(new ProblemDetails
            {
                Title = "Feedback already exists for this repair request."
            });
        }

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
                feedback.CreatedAt));
    }

    private static FeedbackResponse ToResponse(Feedback feedback) =>
        new(
            feedback.Id,
            feedback.RepairRequestId,
            feedback.CustomerId,
            feedback.Customer.FullName,
            feedback.Rating,
            feedback.Comment,
            feedback.CreatedAt);
}

public sealed class CreateFeedbackRequest
{
    [System.ComponentModel.DataAnnotations.Range(1, int.MaxValue)]
    public int RepairRequestId { get; init; }

    [System.ComponentModel.DataAnnotations.Range(1, 5)]
    public int Rating { get; init; }

    [System.ComponentModel.DataAnnotations.StringLength(1000)]
    public string? Comment { get; init; }
}

public sealed record FeedbackResponse(
    int Id,
    int RepairRequestId,
    int CustomerId,
    string CustomerName,
    int Rating,
    string? Comment,
    DateTime CreatedAt);
