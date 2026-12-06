
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Warranty.Constants;
using Warranty.Data;
using Warranty.Dtos;
using Warranty.Models;

namespace Warranty.Controllers;

/// <summary>
/// Read-only access to system activity history for administrators.
/// </summary>
[ApiController]
[Authorize(Policy = Policies.AdminOnly)]
[Route("api/audit-logs")]
public sealed class AuditLogsController(AppDbContext dbContext) : ControllerBase
{
    /// <summary>
    /// Gets a paged list of audit logs. Admin access only.
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<PagedResult<AuditLog>>> GetAll(
        [FromQuery] QueryParameters query,
        [FromQuery] string? action,
        [FromQuery] string? entityName,
        CancellationToken cancellationToken)
    {
        var logs = dbContext.AuditLogs.AsNoTracking();

        if (query.NormalizedKeyword is { } keyword)
        {
            logs = logs.Where(log =>
                log.UserName.ToLower().Contains(keyword) ||
                log.Action.ToLower().Contains(keyword) ||
                log.EntityName.ToLower().Contains(keyword) ||
                (log.EntityId != null &&
                 log.EntityId.ToLower().Contains(keyword)));
        }

        if (!string.IsNullOrWhiteSpace(action))
        {
            var normalizedAction = action.Trim().ToUpperInvariant();
            logs = logs.Where(log => log.Action == normalizedAction);
        }

        if (!string.IsNullOrWhiteSpace(entityName))
        {
            var normalizedEntity = entityName.Trim().ToLowerInvariant();
            logs = logs.Where(log =>
                log.EntityName.ToLower() == normalizedEntity);
        }

        var totalCount = await logs.CountAsync(cancellationToken);

        var sortedLogs = (query.SortBy?.ToLowerInvariant()) switch
        {
            "username" => query.IsDescending
                ? logs.OrderByDescending(log => log.UserName)
                : logs.OrderBy(log => log.UserName),
            "action" => query.IsDescending
                ? logs.OrderByDescending(log => log.Action)
                : logs.OrderBy(log => log.Action),
            "entityname" => query.IsDescending
                ? logs.OrderByDescending(log => log.EntityName)
                : logs.OrderBy(log => log.EntityName),
            "entityid" => query.IsDescending
                ? logs.OrderByDescending(log => log.EntityId)
                : logs.OrderBy(log => log.EntityId),
            "id" => query.IsDescending
                ? logs.OrderByDescending(log => log.Id)
                : logs.OrderBy(log => log.Id),
            _ => query.IsDescending
                ? logs.OrderByDescending(log => log.CreatedAt)
                : logs.OrderBy(log => log.CreatedAt)
        };

        var items = await sortedLogs
            .ThenByDescending(log => log.Id)
            .Skip(query.Skip)
            .Take(query.Take)
            .ToListAsync(cancellationToken);

        return Ok(
            PagedResult<AuditLog>.Create(
                items,
                query.PageNumber,
                query.Take,
                totalCount));
    }

    /// <summary>
    /// Gets one audit log entry by ID. Admin access only.
    /// </summary>
    [HttpGet("{id:long}")]
    public async Task<ActionResult<AuditLog>> GetById(
        long id,
        CancellationToken cancellationToken)
    {
        var log = await dbContext.AuditLogs
            .AsNoTracking()
            .SingleOrDefaultAsync(
                item => item.Id == id,
                cancellationToken);

        return log is null ? NotFound() : Ok(log);
    }
}
