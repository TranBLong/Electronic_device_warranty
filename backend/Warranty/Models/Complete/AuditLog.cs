namespace Warranty.Models;

/// <summary>
/// Stores a snapshot of an important action performed in the system.
/// UserId is intentionally not configured as a foreign key so audit history
/// remains available even if the corresponding user account is removed.
/// </summary>
public class AuditLog
{
    public long Id { get; set; }

    public int? UserId { get; set; }

    public required string UserName { get; set; }

    /// <summary>CREATE, UPDATE, DELETE, LOGIN, or another application action.</summary>
    public required string Action { get; set; }

    /// <summary>Name of the affected entity, for example Product or WarrantyCard.</summary>
    public required string EntityName { get; set; }

    /// <summary>Identifier of the affected record, stored as text to support different key types.</summary>
    public string? EntityId { get; set; }

    /// <summary>JSON snapshot of values before the action.</summary>
    public string? OldValues { get; set; }

    /// <summary>JSON snapshot of values after the action.</summary>
    public string? NewValues { get; set; }

    public string? IpAddress { get; set; }

    public string? UserAgent { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
