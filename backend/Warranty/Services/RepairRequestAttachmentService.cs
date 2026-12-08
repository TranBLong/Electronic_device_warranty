using Microsoft.Extensions.Options;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using Warranty.Data;
using Warranty.Models;
using Warranty.Options;

namespace Warranty.Services;

public sealed class RepairRequestAttachmentService(
    AppDbContext dbContext,
    IOptions<UploadOptions> uploadOptions,
    IWebHostEnvironment env,
    ILogger<RepairRequestAttachmentService> logger)
{
    private readonly UploadOptions _options = uploadOptions.Value;

    public async Task<RepairRequestAttachment> SaveAsync(
        int repairRequestId, int uploadedById, IFormFile file, CancellationToken ct = default)
    {
        await ValidateAsync(file, ct);
        var incomingHash = await ComputeSha256Async(file, ct);
        var existingAttachments = await dbContext.RepairRequestAttachments
            .Where(attachment => attachment.RepairRequestId == repairRequestId)
            .ToListAsync(ct);
        foreach (var existing in existingAttachments)
        {
            if (existing.FileSize != file.Length) continue;
            var existingPath = GetPhysicalPath(existing.FilePath);
            if (!File.Exists(existingPath)) continue;
            await using var existingStream = File.OpenRead(existingPath);
            var existingHash = await ComputeSha256Async(existingStream, ct);
            if (CryptographicOperations.FixedTimeEquals(incomingHash, existingHash))
                throw new FileValidationException($"Tệp '{file.FileName}' đã tồn tại trong yêu cầu sửa chữa.");
        }

        var root = GetRootPath();
        var folder = Path.Combine(root, "repair-requests", repairRequestId.ToString());
        Directory.CreateDirectory(folder);

        var safeName = Sanitize(file.FileName);
        var unique = $"{Guid.NewGuid():N}_{safeName}";
        var fullPath = Path.Combine(folder, unique);
        var relative = Path.Combine("repair-requests", repairRequestId.ToString(), unique).Replace('\\', '/');

        await using (var stream = new FileStream(fullPath, FileMode.CreateNew))
            await file.CopyToAsync(stream, ct);

        var attachment = new RepairRequestAttachment
        {
            RepairRequestId = repairRequestId,
            UploadedById = uploadedById,
            FileName = safeName,
            FilePath = relative,
            ContentType = file.ContentType,
            FileSize = file.Length,
            UploadedAt = DateTime.UtcNow
        };
        dbContext.RepairRequestAttachments.Add(attachment);
        try { await dbContext.SaveChangesAsync(ct); }
        catch { dbContext.Entry(attachment).State = EntityState.Detached; DeleteIfExists(relative); throw; }
        logger.LogInformation("Attachment {Name} saved for RR {Id}", safeName, repairRequestId);
        return attachment;
    }

    public string GetPhysicalPath(string relativePath)
    {
        var root = GetRootPath();
        var fullPath = Path.GetFullPath(Path.Combine(root, relativePath));
        var relative = Path.GetRelativePath(root, fullPath);
        if (relative == "." || relative == ".." ||
            relative.StartsWith($"..{Path.DirectorySeparatorChar}", StringComparison.Ordinal) ||
            Path.IsPathRooted(relative))
        {
            throw new InvalidOperationException("Attachment path is outside the upload directory.");
        }

        return fullPath;
    }

    public void DeleteIfExists(string relativePath)
    {
        try
        {
            Delete(relativePath);
        }
        catch (Exception exception)
        {
            logger.LogWarning(exception, "Could not delete attachment file {RelativePath}", relativePath);
        }
    }

    public void Delete(string relativePath)
    {
        var physicalPath = GetPhysicalPath(relativePath);
        if (File.Exists(physicalPath))
            File.Delete(physicalPath);
    }

    private string GetRootPath() => Path.GetFullPath(Path.IsPathRooted(_options.RootPath)
        ? _options.RootPath
        : Path.Combine(env.ContentRootPath, _options.RootPath));

    private static async Task<byte[]> ComputeSha256Async(IFormFile file, CancellationToken cancellationToken)
    {
        await using var stream = file.OpenReadStream();
        return await ComputeSha256Async(stream, cancellationToken);
    }

    private static async Task<byte[]> ComputeSha256Async(Stream stream, CancellationToken cancellationToken)
    {
        return await SHA256.HashDataAsync(stream, cancellationToken);
    }

    private async Task ValidateAsync(IFormFile file, CancellationToken cancellationToken)
    {
        if (file.Length <= 0) throw new FileValidationException("Empty file.");
        if (file.Length > _options.MaxFileSizeBytes)
            throw new FileValidationException($"Max size {_options.MaxFileSizeBytes / 1024 / 1024} MB.");
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (!_options.AllowedExtensions.Contains(ext, StringComparer.OrdinalIgnoreCase))
            throw new FileValidationException($"Extension '{ext}' not allowed.");
        if (!_options.AllowedContentTypes.Contains(file.ContentType, StringComparer.OrdinalIgnoreCase))
            throw new FileValidationException($"Content type '{file.ContentType}' not allowed.");

        var expectedContentType = GetExpectedContentType(ext);
        if (expectedContentType is not null &&
            !string.Equals(file.ContentType, expectedContentType, StringComparison.OrdinalIgnoreCase))
        {
            throw new FileValidationException($"Content type does not match extension '{ext}'.");
        }

        if (!await HasValidSignatureAsync(file, ext, cancellationToken))
            throw new FileValidationException($"File content does not match extension '{ext}'.");
    }

    internal static async Task<bool> HasValidSignatureAsync(IFormFile file, string extension, CancellationToken ct)
    {
        var signature = GetExpectedSignature(extension);
        if (signature is null) return false;
        var header = new byte[extension == ".webp" ? 12 : signature.Length];
        await using var stream = file.OpenReadStream();
        var count = 0;
        while (count < header.Length)
        {
            var read = await stream.ReadAsync(header.AsMemory(count), ct);
            if (read == 0) break;
            count += read;
        }
        if (count != header.Length || !header.AsSpan(0, signature.Length).SequenceEqual(signature)) return false;
        return extension != ".webp" || header.AsSpan(8, 4).SequenceEqual("WEBP"u8);
    }

    private static byte[]? GetExpectedSignature(string extension) => extension switch
    {
        ".jpg" or ".jpeg" => [0xFF, 0xD8, 0xFF],
        ".png" => [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A],
        ".pdf" => [0x25, 0x50, 0x44, 0x46, 0x2D],
        ".gif" => [0x47, 0x49, 0x46, 0x38],
        ".webp" => [0x52, 0x49, 0x46, 0x46],
        _ => null
    };

    internal static string? GetExpectedContentType(string extension) => extension switch
    {
        ".jpg" or ".jpeg" => "image/jpeg",
        ".png" => "image/png",
        ".pdf" => "application/pdf",
        ".gif" => "image/gif",
        ".webp" => "image/webp",
        _ => null
    };

    private static string Sanitize(string name)
    {
        var f = Path.GetFileName(name.Replace('\\', '/'));
        foreach (var c in Path.GetInvalidFileNameChars()) f = f.Replace(c, '_');
        if (f.Length > 180) f = f[..160] + Path.GetExtension(f);
        return string.IsNullOrWhiteSpace(f) ? "file" : f;
    }
}
