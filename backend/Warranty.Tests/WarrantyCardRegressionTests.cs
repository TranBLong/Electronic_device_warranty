
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Warranty.Controllers;
using Warranty.Data;
using Warranty.Dtos;
using Warranty.Enums;
using Warranty.Models;
using Warranty.Services;

namespace Warranty.Tests;

public sealed class WarrantyCardRegressionTests
{
    [Fact]
    public async Task CreateAsync_RejectsSecondNonVoidedCard()
    {
        await using var database = await TestDatabase.CreateAsync();

        var customer = NewUser();
        var product = NewProduct();

        database.Context.Users.Add(customer);
        database.Context.Products.Add(product);
        await database.Context.SaveChangesAsync();

        var service = new WarrantyCardService(database.Context);

        var request = new CreateWarrantyCardRequest
        {
            ProductId = product.Id,
            CustomerId = customer.Id,
            StartDate = DateTime.UtcNow.Date
        };

        // Tạo thẻ lần thứ nhất.
        var firstResult = await service.CreateAsync(
            request, CancellationToken.None);

        Assert.True(firstResult.IsSuccess);

        // Tạo thẻ lần thứ hai phải bị từ chối.
        var secondResult = await service.CreateAsync(
            request, CancellationToken.None);

        Assert.False(secondResult.IsSuccess);

        Assert.Equal(
            ServiceErrorCode.Invalid,
            secondResult.ErrorCode);

        Assert.Equal(
            1,
            await database.Context.WarrantyCards.CountAsync());
    }

    [Fact]
    public async Task CreateAsync_AllowsNewCardWhenPreviousCardIsVoided()
    {
        await using var database = await TestDatabase.CreateAsync();

        var customer = NewUser();
        var product = NewProduct();

        database.Context.Users.Add(customer);
        database.Context.Products.Add(product);
        await database.Context.SaveChangesAsync();

        // Thêm thẻ cũ đã bị hủy.
        var oldCard = new WarrantyCard
        {
            ProductId = product.Id,
            CustomerId = customer.Id,
            StartDate = DateTime.UtcNow.Date.AddMonths(-12),
            EndDate = DateTime.UtcNow.Date,
            Status = WarrantyStatus.Voided
        };

        database.Context.WarrantyCards.Add(oldCard);
        await database.Context.SaveChangesAsync();

        var service = new WarrantyCardService(database.Context);

        var result = await service.CreateAsync(
            new CreateWarrantyCardRequest
            {
                ProductId = product.Id,
                CustomerId = customer.Id,
                StartDate = DateTime.UtcNow.Date
            },
            CancellationToken.None);

        Assert.True(result.IsSuccess);

        Assert.Equal(
            2,
            await database.Context.WarrantyCards.CountAsync());

        Assert.Equal(
            1,
            await database.Context.WarrantyCards.CountAsync(
                card => card.Status == WarrantyStatus.Active));
    }

    [Fact]
    public async Task CreateAsync_RejectsFutureStartDate()
    {
        await using var database = await TestDatabase.CreateAsync();
        var customer = NewUser();
        var product = NewProduct();
        database.Context.Users.Add(customer);
        database.Context.Products.Add(product);
        await database.Context.SaveChangesAsync();

        var service = new WarrantyCardService(database.Context);
        var result = await service.CreateAsync(new CreateWarrantyCardRequest
        {
            ProductId = product.Id,
            CustomerId = customer.Id,
            StartDate = DateTime.UtcNow.Date.AddDays(1)
        }, CancellationToken.None);

        Assert.False(result.IsSuccess);
        Assert.Equal(ServiceErrorCode.Invalid, result.ErrorCode);
        Assert.Empty(await database.Context.WarrantyCards.ToListAsync());
    }

    [Fact]
    public async Task CreateAsync_RejectsWarrantyPeriodThatAlreadyExpired()
    {
        await using var database = await TestDatabase.CreateAsync();
        var customer = NewUser();
        var product = NewProduct();
        database.Context.Users.Add(customer);
        database.Context.Products.Add(product);
        await database.Context.SaveChangesAsync();

        var service = new WarrantyCardService(database.Context);
        var result = await service.CreateAsync(new CreateWarrantyCardRequest
        {
            ProductId = product.Id,
            CustomerId = customer.Id,
            StartDate = DateTime.UtcNow.Date.AddMonths(-13)
        }, CancellationToken.None);

        Assert.False(result.IsSuccess);
        Assert.Equal(ServiceErrorCode.Invalid, result.ErrorCode);
        Assert.Empty(await database.Context.WarrantyCards.ToListAsync());
    }

    [Fact]
    public async Task LookupBySerial_IgnoresVoidedCardAndReturnsLatestValidCard()
    {
        await using var database = await TestDatabase.CreateAsync();

        var customer = NewUser();
        var product = NewProduct();

        database.Context.Users.Add(customer);
        database.Context.Products.Add(product);
        await database.Context.SaveChangesAsync();

        var oldCard = new WarrantyCard
        {
            ProductId = product.Id,
            CustomerId = customer.Id,
            StartDate = DateTime.UtcNow.Date.AddMonths(-24),
            EndDate = DateTime.UtcNow.Date.AddMonths(-12),
            Status = WarrantyStatus.Voided
        };

        var latestCard = new WarrantyCard
        {
            ProductId = product.Id,
            CustomerId = customer.Id,
            StartDate = DateTime.UtcNow.Date,
            EndDate = DateTime.UtcNow.Date.AddMonths(12),
            Status = WarrantyStatus.Active
        };

        database.Context.WarrantyCards.AddRange(
            oldCard, latestCard);

        await database.Context.SaveChangesAsync();

        var controller = new WarrantyCardsController(
            database.Context,
            new WarrantyCardService(database.Context));

        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(
                    new ClaimsIdentity(
                    [
                        new Claim(
                            JwtRegisteredClaimNames.Sub,
                            "1"),
                        new Claim("role", nameof(UserRole.Manager))
                    ],
                    "Test",
                    ClaimTypes.Name,
                    "role"))
            }
        };

        var result = await controller.LookupBySerial(
            product.SerialNumber,
            CancellationToken.None);

        var response = Assert.IsType<WarrantyCardLookupResponse>(
            Assert.IsType<OkObjectResult>(result.Result).Value);

        Assert.Equal(latestCard.Id, response.Id);
        Assert.Equal(WarrantyStatus.Active, response.Status);
    }

    private static User NewUser() => new()
    {
        FullName = "Test Customer",
        Email = $"customer-{Guid.NewGuid():N}@example.com",
        PasswordHash = BCrypt.Net.BCrypt.HashPassword(
            "StrongPassword123"),
        Role = UserRole.Customer,
        IsActive = true
    };

    private static Product NewProduct() => new()
    {
        Name = "Laptop",
        Brand = "Example",
        Model = "X1",
        SerialNumber = Guid.NewGuid().ToString("N").ToUpperInvariant(),
        WarrantyMonths = 12
    };

    private sealed class TestDatabase : IAsyncDisposable
    {
        private readonly SqliteConnection connection;

        private TestDatabase(
            SqliteConnection connection,
            AppDbContext context)
        {
            this.connection = connection;
            Context = context;
        }

        public AppDbContext Context { get; }

        public static async Task<TestDatabase> CreateAsync()
        {
            var connection = new SqliteConnection(
                "Data Source=:memory:");

            await connection.OpenAsync();

            var options = new DbContextOptionsBuilder<AppDbContext>()
                .UseSqlite(connection)
                .Options;

            var context = new AppDbContext(options);

            await context.Database.EnsureCreatedAsync();

            return new TestDatabase(connection, context);
        }

        public async ValueTask DisposeAsync()
        {
            await Context.DisposeAsync();
            await connection.DisposeAsync();
        }
    }
}
