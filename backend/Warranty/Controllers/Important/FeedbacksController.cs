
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
    [Authorize(Roles = "Admin,Manager,Customer,Technician")]
    public async Task<ActionResult<PagedResult<FeedbackResponse>>> GetAll(
        [FromQuery] QueryParameters query,
        CancellationToken ct)
    {
        var feedbackQuery = db.Feedbacks
            .AsNoTracking()
            .Include(f => f.Customer)
            .Include(f => f.RepairRequest).ThenInclude(r => r.Technician)
            .AsQueryable();
        if (User.IsInRole(Roles.Customer) || User.IsInRole(Roles.Technician))
        {
            if (!User.TryGetUserId(out var uid)) return Unauthorized();
            feedbackQuery = User.IsInRole(Roles.Customer)
                ? feedbackQuery.Where(f => f.CustomerId == uid)
                : feedbackQuery.Where(f => f.RepairRequest.TechnicianId == uid);
        }

        feedbackQuery = (query.SortBy?.ToLowerInvariant()) switch
        {
            "repairrequest" or "repairrequestid" => query.IsDescending ? feedbackQuery.OrderByDescending(f => f.RepairRequestId).ThenByDescending(f => f.Id) : feedbackQuery.OrderBy(f => f.RepairRequestId).ThenBy(f => f.Id),
            "customer" or "customername" => query.IsDescending ? feedbackQuery.OrderByDescending(f => f.Customer.FullName).ThenByDescending(f => f.Id) : feedbackQuery.OrderBy(f => f.Customer.FullName).ThenBy(f => f.Id),
            "technician" or "technicianname" => query.IsDescending ? feedbackQuery.OrderByDescending(f => f.RepairRequest.Technician!.FullName).ThenByDescending(f => f.Id) : feedbackQuery.OrderBy(f => f.RepairRequest.Technician!.FullName).ThenBy(f => f.Id),
            "rating" => query.IsDescending ? feedbackQuery.OrderByDescending(f => f.Rating).ThenByDescending(f => f.Id) : feedbackQuery.OrderBy(f => f.Rating).ThenBy(f => f.Id),
            "comment" => query.IsDescending ? feedbackQuery.OrderByDescending(f => f.Comment).ThenByDescending(f => f.Id) : feedbackQuery.OrderBy(f => f.Comment).ThenBy(f => f.Id),
            "id" => query.IsDescending ? feedbackQuery.OrderByDescending(f => f.Id) : feedbackQuery.OrderBy(f => f.Id),
            _ => query.IsDescending ? feedbackQuery.OrderByDescending(f => f.CreatedAt).ThenByDescending(f => f.Id) : feedbackQuery.OrderBy(f => f.CreatedAt).ThenBy(f => f.Id)
        };

        var totalCount = await feedbackQuery.CountAsync(ct);

        var items = await feedbackQuery
            .Skip(query.Skip)
            .Take(query.Take)
            .Select(f => new FeedbackResponse(
                f.Id,
                f.RepairRequestId,
                f.CustomerId,
                f.Customer.FullName,
                f.Rating,
                f.Comment,
                f.CreatedAt,
                f.RepairRequest.TechnicianId,
                f.RepairRequest.Technician == null ? null : f.RepairRequest.Technician.FullName))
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
            .Include(f => f.RepairRequest).ThenInclude(r => r.Technician)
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
            .Include(r => r.WarrantyCard).Include(r => r.Technician)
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
                feedback.CreatedAt, rr.TechnicianId, rr.Technician?.FullName));
    }

    private static FeedbackResponse ToResponse(Feedback feedback) =>
        new(
            feedback.Id,
            feedback.RepairRequestId,
            feedback.CustomerId,
            feedback.Customer.FullName,
            feedback.Rating,
            feedback.Comment,
            feedback.CreatedAt, feedback.RepairRequest.TechnicianId, feedback.RepairRequest.Technician?.FullName);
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
    DateTime CreatedAt,
    int? TechnicianId = null,
    string? TechnicianName = null);
