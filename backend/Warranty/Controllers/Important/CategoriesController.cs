
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Warranty.Constants;
using Warranty.Data;
using Warranty.Dtos;
using Warranty.Enums;
using Warranty.Models;

namespace Warranty.Controllers;

[ApiController]
[Authorize]
[Route("api/categories")]
public sealed class CategoriesController(AppDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<CategoryResponse>>> GetAll(
        [FromQuery] QueryParameters query,
        CancellationToken cancellationToken)
    {
        var q = dbContext.Categories.AsNoTracking()
            .Where(c => c.IsActive);

        if (query.NormalizedKeyword is { } term)
        {
            q = q.Where(c =>
                c.Name.ToLower().Contains(term) ||
                (c.Description != null && c.Description.ToLower().Contains(term)));
        }

        q = (query.SortBy?.ToLowerInvariant()) switch
        {
            "description" => query.IsDescending
                ? q.OrderByDescending(c => c.Description).ThenByDescending(c => c.Id)
                : q.OrderBy(c => c.Description).ThenBy(c => c.Id),

            "created" or "createdat" => query.IsDescending
                ? q.OrderByDescending(c => c.CreatedAt).ThenByDescending(c => c.Id)
                : q.OrderBy(c => c.CreatedAt).ThenBy(c => c.Id),

            "id" => query.IsDescending
                ? q.OrderByDescending(c => c.Id)
                : q.OrderBy(c => c.Id),

            _ => query.IsDescending
                ? q.OrderByDescending(c => c.Name).ThenByDescending(c => c.Id)
                : q.OrderBy(c => c.Name).ThenBy(c => c.Id)
        };

        var total = await q.CountAsync(cancellationToken);

        var items = await q
            .Skip(query.Skip)
            .Take(query.Take)
            .Select(c => new CategoryResponse(
                c.Id, c.Name, c.Description, c.IsActive, c.CreatedAt))
            .ToListAsync(cancellationToken);

        return Ok(PagedResult<CategoryResponse>.Create(
            items, query.PageNumber, query.Take, total));
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<CategoryResponse>> GetById(
        int id,
        CancellationToken cancellationToken)
    {
        var category = await dbContext.Categories.AsNoTracking()
            .SingleOrDefaultAsync(c => c.Id == id, cancellationToken);

        if (category is null)
            return NotFound();

        return Ok(ToResponse(category));
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanManageCatalog)]
    public async Task<ActionResult<CategoryResponse>> Create(
        [FromBody] CategoryRequest request,
        CancellationToken cancellationToken)
    {
        var name = request.Name.Trim();

        if (await dbContext.Categories.AnyAsync(
            c => c.Name == name, cancellationToken))
        {
            return Conflict(new ProblemDetails
            {
                Title = "Category name already exists."
            });
        }

        var category = new Category
        {
            Name = name,
            Description = request.Description?.Trim(),
            IsActive = true
        };

        dbContext.Categories.Add(category);

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex) when (IsUniqueViolation(ex))
        {
            return Conflict(new ProblemDetails
            {
                Title = "Category name already exists."
            });
        }

        return CreatedAtAction(
            nameof(GetById),
            new { id = category.Id },
            ToResponse(category));
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanManageCatalog)]
    public async Task<ActionResult<CategoryResponse>> Update(
        int id,
        [FromBody] CategoryRequest request,
        CancellationToken cancellationToken)
    {
        var category = await dbContext.Categories
            .SingleOrDefaultAsync(c => c.Id == id, cancellationToken);

        if (category is null)
            return NotFound();

        var name = request.Name.Trim();

        var duplicate = await dbContext.Categories.AnyAsync(
            c => c.Id != id && c.Name == name,
            cancellationToken);

        if (duplicate)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Category name already exists."
            });
        }

        category.Name = name;
        category.Description = request.Description?.Trim();

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex) when (IsUniqueViolation(ex))
        {
            return Conflict(new ProblemDetails
            {
                Title = "Category name already exists."
            });
        }

        return Ok(ToResponse(category));
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.CanManageCatalog)]
    public async Task<IActionResult> Deactivate(
        int id,
        CancellationToken cancellationToken)
    {
        var category = await dbContext.Categories
            .SingleOrDefaultAsync(c => c.Id == id, cancellationToken);

        if (category is null)
            return NotFound();

        category.IsActive = false;
        await dbContext.SaveChangesAsync(cancellationToken);

        return NoContent();
    }

    private static CategoryResponse ToResponse(Category category) =>
        new(
            category.Id,
            category.Name,
            category.Description,
            category.IsActive,
            category.CreatedAt);

    private static bool IsUniqueViolation(DbUpdateException exception) =>
        exception.InnerException is SqlException
        {
            Number: 2601 or 2627
        };
}

public sealed class CategoryRequest
{
    [System.ComponentModel.DataAnnotations.Required]
    [System.ComponentModel.DataAnnotations.StringLength(
        100, MinimumLength = 1)]
    public string Name { get; init; } = string.Empty;

    [System.ComponentModel.DataAnnotations.StringLength(500)]
    public string? Description { get; init; }
}

public sealed record CategoryResponse(
    int Id,
    string Name,
    string? Description,
    bool IsActive,
    DateTime CreatedAt);
