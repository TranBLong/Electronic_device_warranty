using Microsoft.EntityFrameworkCore;
using Warranty.Data;
using Warranty.Enums;

namespace Warranty.Services;

public sealed record TechnicianPerformanceResponse(int Id, string FullName, int? ServiceCenterId,
    string? ServiceCenterName, double? AverageRating, int RatingCount, int OpenJobs, int CompletedJobs, double Score);

public static class TechnicianPerformanceService
{
    public static double CalculateScore(double? averageRating, int ratingCount, int openJobs)
    {
        // Three neutral prior ratings temper tiny samples. Penalize each currently open assignment.
        var adjusted = ((averageRating ?? 0) * ratingCount + 3 * 3.5) / (ratingCount + 3);
        return Math.Round(Math.Max(0, adjusted * 20 - 7 * openJobs), 2);
    }

    public static async Task<IReadOnlyList<TechnicianPerformanceResponse>> GetAsync(AppDbContext db, int? centerId, CancellationToken ct)
    {
        var hasCenters = await db.ServiceCenters.AnyAsync(c => c.IsActive, ct);
        var technicians = await db.Users.AsNoTracking()
            .Where(u => u.Role == UserRole.Technician && u.IsActive &&
                (!centerId.HasValue || u.ServiceCenterId == centerId) &&
                (!hasCenters || u.ServiceCenterId.HasValue) &&
                (u.ServiceCenterId == null || u.ServiceCenter!.IsActive))
            .Select(u => new { u.Id, u.FullName, u.ServiceCenterId, CenterName = u.ServiceCenter == null ? null : u.ServiceCenter.Name })
            .ToListAsync(ct);
        var ids = technicians.Select(t => t.Id).ToArray();
        var jobs = await db.RepairRequests.AsNoTracking()
            .Where(r => r.TechnicianId.HasValue && ids.Contains(r.TechnicianId.Value))
            .GroupBy(r => r.TechnicianId!.Value)
            .Select(g => new { Id = g.Key,
                Open = g.Count(r => r.Status == RepairRequestStatus.Received || r.Status == RepairRequestStatus.InProgress),
                Done = g.Count(r => r.Status == RepairRequestStatus.Completed || r.Status == RepairRequestStatus.Returned) })
            .ToDictionaryAsync(x => x.Id, ct);
        var ratings = await db.Feedbacks.AsNoTracking()
            .Where(f => f.RepairRequest.TechnicianId.HasValue && ids.Contains(f.RepairRequest.TechnicianId.Value)
                && (f.RepairRequest.Status == RepairRequestStatus.Completed || f.RepairRequest.Status == RepairRequestStatus.Returned))
            .GroupBy(f => f.RepairRequest.TechnicianId!.Value)
            .Select(g => new { Id = g.Key, Average = g.Average(f => (double)f.Rating), Count = g.Count() })
            .ToDictionaryAsync(x => x.Id, ct);
        return technicians.Select(t => {
            var job = jobs.GetValueOrDefault(t.Id);
            var rating = ratings.GetValueOrDefault(t.Id);
            var score = CalculateScore(rating?.Average, rating?.Count ?? 0, job?.Open ?? 0);
            return new TechnicianPerformanceResponse(t.Id, t.FullName, t.ServiceCenterId, t.CenterName,
                rating?.Average, rating?.Count ?? 0, job?.Open ?? 0, job?.Done ?? 0, score);
        }).OrderByDescending(t => t.Score).ThenBy(t => t.OpenJobs).ThenByDescending(t => t.CompletedJobs).ThenBy(t => t.Id).ToList();
    }
}
