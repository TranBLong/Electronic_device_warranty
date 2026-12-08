
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Warranty.Constants;
using Warranty.Data;
using Warranty.Enums;
using Warranty.Models;
using Warranty.Services;

namespace Warranty.Controllers;

[ApiController]
[Authorize]
[Route("api/payments")]
public sealed class PaymentsController(
    AppDbContext db,
    NotificationService notifications) : ControllerBase
{
    [HttpGet]
    [Authorize(Policy = Policies.CanManageBilling)]
    public async Task<ActionResult<IReadOnlyList<PaymentResponse>>> GetByInvoice(
        [FromQuery] int invoiceId,
        CancellationToken ct)
    {
        var items = await db.Payments.AsNoTracking()
            .Include(p => p.ReceivedBy)
            .Where(p => p.InvoiceId == invoiceId)
            .OrderByDescending(p => p.PaidAt)
            .Select(p => new PaymentResponse(
                p.Id,
                p.InvoiceId,
                p.Amount,
                p.Method.ToString(),
                p.Note,
                p.PaidAt,
                p.ReceivedBy.FullName))
            .ToListAsync(ct);

        return Ok(items);
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanManageBilling)]
    public async Task<ActionResult<PaymentResponse>> Create(
        [FromBody] CreatePaymentRequest req,
        CancellationToken ct)
    {
        if (!User.TryGetUserId(out var staffId))
            return Unauthorized();

        if (req.Amount <= 0)
            return BadRequest(new ProblemDetails
            {
                Title = "Amount must be positive."
            });

        if (!Enum.IsDefined(req.Method))
            return BadRequest(new ProblemDetails
            {
                Title = "Payment method is invalid."
            });

        await using var transaction =
            await db.Database.BeginTransactionAsync(ct);

        Invoice? invoice;
        Payment payment;

        try
        {
            invoice = await db.Invoices
                .Include(i => i.Payments)
                .Include(i => i.RepairRequest)
                    .ThenInclude(r => r.WarrantyCard)
                .SingleOrDefaultAsync(i => i.Id == req.InvoiceId, ct);

            if (invoice is null)
                return NotFound();

            if (invoice.Status is InvoiceStatus.Paid or InvoiceStatus.Cancelled)
            {
                return Conflict(new ProblemDetails
                {
                    Title = invoice.Status == InvoiceStatus.Cancelled
                        ? "Cancelled invoices cannot accept payments."
                        : "Invoice has already been paid."
                });
            }

            var paidSoFar = invoice.Payments.Sum(p => p.Amount);

            if (paidSoFar + req.Amount > invoice.TotalAmount)
                return BadRequest(new ProblemDetails
                {
                    Title = "Payment exceeds invoice total."
                });

            payment = new Payment
            {
                InvoiceId = invoice.Id,
                ReceivedById = staffId,
                Amount = req.Amount,
                Method = req.Method,
                Note = req.Note?.Trim(),
                PaidAt = DateTime.UtcNow
            };

            db.Payments.Add(payment);

            var newTotal = paidSoFar + req.Amount;

            if (newTotal >= invoice.TotalAmount)
            {
                invoice.Status = InvoiceStatus.Paid;
                invoice.PaidAt = DateTime.UtcNow;
            }
            else
            {
                invoice.Status = InvoiceStatus.PartiallyPaid;
            }

            invoice.RowVersion = Guid.NewGuid();

            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            await transaction.RollbackAsync(ct);

            return Conflict(new ProblemDetails
            {
                Title = "Invoice was updated by another payment request. Reload and try again."
            });
        }

        var customerId = invoice.RepairRequest.WarrantyCard.CustomerId;

        // Thông báo thanh toán cho khách hàng sau khi transaction đã commit.
        try
        {
            var isFullyPaid = invoice.Status == InvoiceStatus.Paid;

            var paymentMethod = req.Method switch
            {
                PaymentMethod.Cash => "tiền mặt",
                PaymentMethod.BankTransfer => "chuyển khoản",
                _ => req.Method.ToString()
            };

            var title = isFullyPaid
                ? "Thanh toán thành công!"
                : "Thanh toán đã được ghi nhận";

            var message = isFullyPaid
                ? $"Bạn vừa thanh toán thành công hóa đơn " +
                  $"{invoice.InvoiceNumber} với số tiền {req.Amount:N0} ₫ " +
                  $"qua {paymentMethod}. Cảm ơn bạn đã sử dụng dịch vụ của chúng tôi!"
                : $"Bạn vừa thanh toán {req.Amount:N0} ₫ cho hóa đơn " +
                  $"{invoice.InvoiceNumber} qua {paymentMethod}. " +
                  $"Số tiền còn lại cần thanh toán là " +
                  $"{Math.Max(0m, invoice.TotalAmount - invoice.Payments.Sum(p => p.Amount) - req.Amount):N0} ₫.";

            await notifications.NotifyAsync(
                customerId,
                title,
                message,
                NotificationType.Payment,
                invoice.RepairRequestId,
                ct);
        }
        catch (Exception)
        {
            // Không làm thao tác thanh toán thành công bị trả về lỗi
            // chỉ vì gửi thông báo thất bại.
        }

        var staff = await db.Users.AsNoTracking()
            .SingleAsync(u => u.Id == staffId, ct);

        return CreatedAtAction(
            nameof(GetByInvoice),
            new { invoiceId = invoice.Id },
            new PaymentResponse(
                payment.Id,
                payment.InvoiceId,
                payment.Amount,
                payment.Method.ToString(),
                payment.Note,
                payment.PaidAt,
                staff.FullName));
    }
}

public sealed class CreatePaymentRequest
{
    [System.ComponentModel.DataAnnotations.Range(1, int.MaxValue)]
    public int InvoiceId { get; init; }

    [System.ComponentModel.DataAnnotations.Range(
        typeof(decimal), "0.01", "9999999999999999")]
    public decimal Amount { get; init; }

    [System.ComponentModel.DataAnnotations.EnumDataType(
        typeof(PaymentMethod))]
    public PaymentMethod Method { get; init; } = PaymentMethod.Cash;

    [System.ComponentModel.DataAnnotations.StringLength(500)]
    public string? Note { get; init; }
}

public sealed record PaymentResponse(
    int Id,
    int InvoiceId,
    decimal Amount,
    string Method,
    string? Note,
    DateTime PaidAt,
    string ReceivedByName);
