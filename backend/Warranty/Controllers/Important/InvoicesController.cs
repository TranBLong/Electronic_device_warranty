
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
[Route("api/invoices")]
public sealed class InvoicesController(AppDbContext db) : ControllerBase
{
    /// <summary>Lists invoices visible to billing staff.</summary>
    [HttpGet]
    [Authorize(Policy = Policies.CanManageBilling)]
    public async Task<ActionResult<PagedResult<InvoiceResponse>>> GetAll(
        [FromQuery] QueryParameters query,
        [FromQuery] string? status,
        CancellationToken ct)
    {
        var q = db.Invoices.AsNoTracking()
            .Include(i => i.Payments)
            .Include(i => i.RepairRequest)
                .ThenInclude(r => r.WarrantyCard)
                .ThenInclude(w => w.Customer)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(status) &&
            Enum.TryParse<InvoiceStatus>(status, true, out var st))
        {
            q = q.Where(i => i.Status == st);
        }

        if (query.NormalizedKeyword is { } term)
        {
            q = q.Where(i =>
                i.InvoiceNumber.ToLower().Contains(term) ||
                i.RepairRequest.WarrantyCard.Customer.FullName
                    .ToLower().Contains(term));
        }

        q = ApplySorting(q, query);

        var total = await q.CountAsync(ct);

        var items = await q
            .Skip(query.Skip)
            .Take(query.Take)
            .Select(i => ToResponse(i))
            .ToListAsync(ct);

        return Ok(PagedResult<InvoiceResponse>.Create(
            items,
            query.PageNumber,
            query.Take,
            total
        ));
    }

    /// <summary>Gets an invoice by ID with ownership authorization.</summary>
    [HttpGet("{id:int}")]
    public async Task<ActionResult<InvoiceResponse>> GetById(
        int id,
        CancellationToken ct)
    {
        var canManageBilling = User.IsInAnyRole(
            Roles.Admin,
            Roles.Manager,
            Roles.Receptionist
        );

        var isCustomer = User.IsInRole(Roles.Customer);

        if (!canManageBilling && !isCustomer)
            return Forbid();

        int customerId = 0;

        if (isCustomer && !User.TryGetUserId(out customerId))
            return Unauthorized();

        var invoice = await db.Invoices
            .AsNoTracking()
            .Include(i => i.RepairRequest)
                .ThenInclude(r => r.WarrantyCard)
                .ThenInclude(w => w.Customer)
            .Include(i => i.Payments)
            .SingleOrDefaultAsync(i => i.Id == id, ct);

        if (invoice is null)
            return NotFound();

        if (isCustomer &&
            invoice.RepairRequest.WarrantyCard.CustomerId != customerId)
        {
            return Forbid();
        }

        return Ok(ToResponse(invoice));
    }

    /// <summary>Lists invoices belonging to the current customer.</summary>
    [HttpGet("my")]
    [Authorize(Roles = Roles.Customer)]
    public async Task<ActionResult<IReadOnlyList<InvoiceResponse>>> GetMy(
        [FromQuery] QueryParameters query,
        CancellationToken ct)
    {
        if (!User.TryGetUserId(out var uid))
            return Unauthorized();

        var q = db.Invoices
            .AsNoTracking()
            .Include(i => i.Payments)
            .Include(i => i.RepairRequest)
                .ThenInclude(r => r.WarrantyCard)
                .ThenInclude(w => w.Customer)
            .Where(i => i.RepairRequest.WarrantyCard.CustomerId == uid);

        var items = await ApplySorting(q, query)
            .Select(i => ToResponse(i))
            .ToListAsync(ct);

        return Ok(items);
    }

    /// <summary>Creates an invoice for a repair request.</summary>
    [HttpPost]
    [Authorize(Policy = Policies.CanManageBilling)]
    public async Task<ActionResult<InvoiceResponse>> Create(
        [FromBody] CreateInvoiceRequest req,
        CancellationToken ct)
    {
        await using var transaction =
            await db.Database.BeginTransactionAsync(ct);

        try
        {
            var rr = await db.RepairRequests
                .Include(r => r.Parts)
                .SingleOrDefaultAsync(
                    r => r.Id == req.RepairRequestId,
                    ct);

            if (rr is null)
            {
                return NotFound(new ProblemDetails
                {
                    Title = "Repair request not found."
                });
            }

            // Chỉ lập hóa đơn sau khi công việc sửa chữa đã hoàn tất.
            // Phiếu Returned vẫn hợp lệ vì công việc đã hoàn thành trước đó.
            if (rr.Status is not (
                RepairRequestStatus.Completed or
                RepairRequestStatus.Returned))
            {
                return BadRequest(new ProblemDetails
                {
                    Title = "An invoice can only be created for a Completed or Returned repair request."
                });
            }

            // Không cho phép tạo hóa đơn trùng.
            if (await db.Invoices.AnyAsync(
                i => i.RepairRequestId == req.RepairRequestId,
                ct))
            {
                return Conflict(new ProblemDetails
                {
                    Title = "Invoice already exists for this repair request."
                });
            }

            // Backend tự tính tiền linh kiện từ dữ liệu trong database.
            // Không sử dụng PartsTotal do Frontend gửi lên.
            var partsTotal = rr.Parts.Sum(
                p => p.UnitPrice * p.Quantity
            );

            var labor = rr.LaborCost;

            if (labor < 0)
            {
                return BadRequest(new ProblemDetails
                {
                    Title = "Labor cost cannot be negative."
                });
            }

            // Cùng quy ước với DatabaseSeeder:
            // trong bảo hành thì khách trả 0, dù linh kiện có giá vốn.
            var total = rr.IsChargeable ? partsTotal + labor : 0m;

            var invoice = new Invoice
            {
                RepairRequestId = rr.Id,
                InvoiceNumber = $"INV-{DateTime.UtcNow:yyyyMMdd}-{rr.Id:D5}",
                PartsTotal = partsTotal,
                LaborTotal = rr.IsChargeable ? labor : 0m,
                TotalAmount = total,
                Status = total == 0
                    ? InvoiceStatus.Paid
                    : InvoiceStatus.Unpaid,
                IssuedAt = DateTime.UtcNow,
                PaidAt = total == 0
                    ? DateTime.UtcNow
                    : null
            };

            // Đánh dấu phiếu sửa chữa đã được cập nhật.
            rr.RowVersion = Guid.NewGuid();
            rr.UpdatedAt = DateTime.UtcNow;

            db.Invoices.Add(invoice);

            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);

            invoice = await db.Invoices
                .AsNoTracking()
                .Include(i => i.RepairRequest)
                    .ThenInclude(r => r.WarrantyCard)
                    .ThenInclude(w => w.Customer)
                .SingleAsync(i => i.Id == invoice.Id, ct);

            return CreatedAtAction(
                nameof(GetById),
                new { id = invoice.Id },
                ToResponse(invoice)
            );
        }
        catch (DbUpdateConcurrencyException)
        {
            await transaction.RollbackAsync(ct);

            return Conflict(new ProblemDetails
            {
                Title = "Repair request was changed while creating the invoice. Reload and try again."
            });
        }
    }

    private static IQueryable<Invoice> ApplySorting(
        IQueryable<Invoice> q,
        QueryParameters query)
    {
        var desc = query.IsDescending;

        return (query.SortBy?.ToLowerInvariant()) switch
        {
            "invoicenumber" => desc
                ? q.OrderByDescending(i => i.InvoiceNumber)
                : q.OrderBy(i => i.InvoiceNumber),
            "repairrequestid" => desc
                ? q.OrderByDescending(i => i.RepairRequestId)
                : q.OrderBy(i => i.RepairRequestId),
            "customername" => desc
                ? q.OrderByDescending(i => i.RepairRequest.WarrantyCard.Customer.FullName)
                : q.OrderBy(i => i.RepairRequest.WarrantyCard.Customer.FullName),
            "totalamount" => desc
                ? q.OrderByDescending(i => i.TotalAmount)
                : q.OrderBy(i => i.TotalAmount),
            "status" => desc
                ? q.OrderByDescending(i => i.Status)
                : q.OrderBy(i => i.Status),
            _ => desc
                ? q.OrderByDescending(i => i.IssuedAt)
                : q.OrderBy(i => i.IssuedAt)
        };
    }

    private static InvoiceResponse ToResponse(Invoice i) => new(
        i.Id,
        i.InvoiceNumber,
        i.RepairRequestId,
        i.PartsTotal,
        i.LaborTotal,
        i.TotalAmount,
        i.Status.ToString(),
        i.IssuedAt,
        i.PaidAt,
        i.RepairRequest?.WarrantyCard?.Customer?.FullName,
        i.Payments.Sum(payment => payment.Amount),
        Math.Max(0m, i.TotalAmount - i.Payments.Sum(payment => payment.Amount))
    );
}

public sealed class CreateInvoiceRequest
{
    public int RepairRequestId { get; init; }

    // Giữ để frontend cũ không vỡ contract.
    // Backend không dùng hai field này; tiền công lấy từ RepairRequest.LaborCost.
    public decimal PartsTotal { get; init; } = -1;

    public decimal LaborTotal { get; init; }
}

public sealed record InvoiceResponse(
    int Id,
    string InvoiceNumber,
    int RepairRequestId,
    decimal PartsTotal,
    decimal LaborTotal,
    decimal TotalAmount,
    string Status,
    DateTime IssuedAt,
    DateTime? PaidAt,
    string? CustomerName,
    decimal PaidAmount,
    decimal RemainingAmount
);
