
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Warranty.Constants;
using Warranty.Data;
using Warranty.Dtos;
using Warranty.Models;

namespace Warranty.Controllers;

[ApiController]
[Authorize]
[Route("api/service-centers")]
public sealed class ServiceCentersController(AppDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<ServiceCenterResponse>>> GetAll(
        [FromQuery] QueryParameters query,
        CancellationToken cancellationToken)
    {
        var centers = dbContext.ServiceCenters.AsNoTracking()
            .Where(center => center.IsActive);

        if (query.NormalizedKeyword is { } term)
        {
            centers = centers.Where(center =>
                center.Name.ToLower().Contains(term) ||
                center.Address.ToLower().Contains(term) ||
                (center.Phone != null &&
                 center.Phone.ToLower().Contains(term)));
        }

        centers = (query.SortBy?.ToLowerInvariant()) switch
        {
            "address" => query.IsDescending
                ? centers.OrderByDescending(c => c.Address).ThenByDescending(c => c.Id)
                : centers.OrderBy(c => c.Address).ThenBy(c => c.Id),
            "phone" => query.IsDescending
                ? centers.OrderByDescending(c => c.Phone).ThenByDescending(c => c.Id)
                : centers.OrderBy(c => c.Phone).ThenBy(c => c.Id),
            "status" or "isactive" => query.IsDescending
                ? centers.OrderByDescending(c => c.IsActive).ThenByDescending(c => c.Id)
                : centers.OrderBy(c => c.IsActive).ThenBy(c => c.Id),

            "created" or "createdat" => query.IsDescending
                ? centers.OrderByDescending(c => c.CreatedAt).ThenByDescending(c => c.Id)
                : centers.OrderBy(c => c.CreatedAt).ThenBy(c => c.Id),

            "id" => query.IsDescending
                ? centers.OrderByDescending(c => c.Id)
                : centers.OrderBy(c => c.Id),

            _ => query.IsDescending
                ? centers.OrderByDescending(c => c.Name).ThenByDescending(c => c.Id)
                : centers.OrderBy(c => c.Name).ThenBy(c => c.Id)
        };

        var total = await centers.CountAsync(cancellationToken);

        var items = await centers
            .Skip(query.Skip)
            .Take(query.Take)
            .Select(c => new ServiceCenterResponse(
                c.Id, c.Name, c.Address, c.Phone, c.IsActive, c.CreatedAt))
            .ToListAsync(cancellationToken);

        return Ok(PagedResult<ServiceCenterResponse>.Create(
            items, query.PageNumber, query.Take, total));
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<ServiceCenterResponse>> GetById(
        int id,
        CancellationToken cancellationToken)
    {
        var center = await dbContext.ServiceCenters.AsNoTracking()
            .SingleOrDefaultAsync(c => c.Id == id, cancellationToken);

        if (center is null)
            return NotFound();

        return Ok(ToResponse(center));
    }

    [HttpPost]
    [Authorize(Roles = "Admin,Manager")]
    public async Task<ActionResult<ServiceCenterResponse>> Create(
        [FromBody] ServiceCenterRequest request,
        CancellationToken cancellationToken)
    {
        var name = request.Name.Trim();

        if (await dbContext.ServiceCenters.AnyAsync(
            c => c.Name == name, cancellationToken))
        {
            return Conflict(new ProblemDetails
            {
                Title = "Service center name already exists."
            });
        }

        var center = new ServiceCenter
        {
            Name = name,
            Address = request.Address.Trim(),
            Phone = request.Phone?.Trim(),
            IsActive = true
        };

        dbContext.ServiceCenters.Add(center);

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex) when (IsUniqueViolation(ex))
        {
            return Conflict(new ProblemDetails
            {
                Title = "Service center name already exists."
            });
        }

        return CreatedAtAction(
            nameof(GetById),
            new { id = center.Id },
            ToResponse(center));
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "Admin,Manager")]
    public async Task<ActionResult<ServiceCenterResponse>> Update(
        int id,
        [FromBody] ServiceCenterRequest request,
        CancellationToken cancellationToken)
    {
        var center = await dbContext.ServiceCenters
            .SingleOrDefaultAsync(c => c.Id == id, cancellationToken);

        if (center is null)
            return NotFound();

        var name = request.Name.Trim();

        var duplicate = await dbContext.ServiceCenters.AnyAsync(
            c => c.Id != id && c.Name == name,
            cancellationToken);

        if (duplicate)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Service center name already exists."
            });
        }

        center.Name = name;
        center.Address = request.Address.Trim();
        center.Phone = request.Phone?.Trim();

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex) when (IsUniqueViolation(ex))
        {
            return Conflict(new ProblemDetails
            {
                Title = "Service center name already exists."
            });
        }

        return Ok(ToResponse(center));
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.CanManageServiceCenters)]
    public async Task<IActionResult> Deactivate(
        int id,
        CancellationToken cancellationToken)
    {
        var center = await dbContext.ServiceCenters
            .SingleOrDefaultAsync(c => c.Id == id, cancellationToken);

        if (center is null)
            return NotFound();

        if (await dbContext.Users.AnyAsync(u => u.ServiceCenterId == id && u.IsActive, cancellationToken)
            || await dbContext.RepairRequests.AnyAsync(r => r.ServiceCenterId == id &&
                (r.Status == Warranty.Enums.RepairRequestStatus.Received || r.Status == Warranty.Enums.RepairRequestStatus.InProgress), cancellationToken))
            return Conflict(new ProblemDetails { Title = "Cơ sở còn nhân viên hoặc yêu cầu đang xử lý." });
        center.IsActive = false;
        await dbContext.SaveChangesAsync(cancellationToken);

        return NoContent();
    }

    private static ServiceCenterResponse ToResponse(ServiceCenter center) =>
        new(
            center.Id,
            center.Name,
            center.Address,
            center.Phone,
            center.IsActive,
            center.CreatedAt);

    private static bool IsUniqueViolation(DbUpdateException exception) =>
        exception.InnerException is SqlException
        {
            Number: 2601 or 2627
        };
}

public sealed class ServiceCenterRequest
{
    [System.ComponentModel.DataAnnotations.Required]
    [System.ComponentModel.DataAnnotations.StringLength(
        200, MinimumLength = 1)]
    public string Name { get; init; } = string.Empty;

    [System.ComponentModel.DataAnnotations.Required]
    [System.ComponentModel.DataAnnotations.StringLength(
        500, MinimumLength = 1)]
    public string Address { get; init; } = string.Empty;

    [System.ComponentModel.DataAnnotations.StringLength(30)]
    public string? Phone { get; init; }
}

public sealed record ServiceCenterResponse(
    int Id,
    string Name,
    string Address,
    string? Phone,
    bool IsActive,
    DateTime CreatedAt);
