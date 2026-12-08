using System.ComponentModel.DataAnnotations;
using Warranty.Enums;

namespace Warranty.Dtos;

public sealed class CreateRepairRequest
{
    [Range(0, int.MaxValue)]
    public int WarrantyCardId { get; init; }

    [Range(1, int.MaxValue)]
    public int? CatalogProductId { get; init; }

    [StringLength(200)]
    public string? ProductName { get; init; }

    [Range(1, int.MaxValue)]
    public int? CustomerId { get; init; }

    [Range(1, int.MaxValue)]
    public int? ServiceCenterId { get; init; }

    [Required, StringLength(4000)]
    public string Description { get; init; } = string.Empty;
}

public sealed class AssignTechnicianRequest
{
    [Range(1, int.MaxValue)]
    public int TechnicianId { get; init; }
}

public sealed class ChangeRepairStatusRequest
{
    [EnumDataType(typeof(RepairRequestStatus))]
    public RepairRequestStatus Status { get; init; }
}

public sealed class AddRepairPartRequest
{
    [Range(1, int.MaxValue)]
    public int PartId { get; init; }

    [Range(1, 10000)]
    public int Quantity { get; init; }
}

public sealed class UpdateRepairBillingRequest
{
    public bool IsChargeable { get; init; }

    [Range(typeof(decimal), "0", "9999999999999999")]
    public decimal LaborCost { get; init; }
}

public sealed record RepairBillingResponse(
    int RepairRequestId,
    bool IsChargeable,
    decimal LaborCost);

public sealed record RepairPartLineResponse(
    int Id,
    int PartId,
    string PartCode,
    string PartName,
    int Quantity,
    decimal UnitPrice,
    decimal LineTotal,
    DateTime AddedAt);

public sealed record RepairStatusHistoryResponse(
    int Id,
    RepairRequestStatus? OldStatus,
    RepairRequestStatus NewStatus,
    int ChangedBy,
    DateTime ChangedAt);

public sealed record RepairRequestResponse(
    int Id,
    int WarrantyCardId,
    int CustomerId,
    string CustomerName,
    int? ReceptionistId,
    int? TechnicianId,
    string? TechnicianName,
    string Description,
    RepairRequestStatus Status,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    IReadOnlyList<RepairStatusHistoryResponse> StatusHistory,
    string? ProductName = null,
    int? ServiceCenterId = null,
    string? ServiceCenterName = null,
    bool IsRepairOnly = false,
    bool IsChargeable = false,
    decimal LaborCost = 0,
    bool HasFeedback = false,
    bool HasInvoice = false);

public sealed record DashboardSummaryResponse(
    int TotalWarrantyCards,
    int ActiveWarrantyCards,
    int TotalRepairRequests,
    int ReceivedRepairRequests,
    int InProgressRepairRequests,
    int CompletedRepairRequests);

public sealed record RepairRequestAttachmentResponse(
    int Id,
    string FileName,
    string ContentType,
    long FileSize,
    DateTime UploadedAt,
    int UploadedById,
    bool IsAvailable = true);