
using System.Text;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;
using Microsoft.Extensions.FileProviders;
using Warranty.Constants;
using Warranty.Data;
using Warranty.Middlewares;
using Warranty.Options;
using Warranty.Services;

var builder = WebApplication.CreateBuilder(args);

// ==================== JWT CONFIGURATION ====================

builder.Services.AddOptions<JwtOptions>()
    .Bind(builder.Configuration.GetSection(JwtOptions.SectionName))
    .ValidateDataAnnotations()
    .Validate(o => !string.IsNullOrWhiteSpace(o.SigningKey) &&
                   Encoding.UTF8.GetByteCount(o.SigningKey) >= 32,
        "Jwt:SigningKey must be at least 32 UTF-8 bytes")
    .ValidateOnStart();

// ==================== UPLOAD CONFIGURATION ====================

builder.Services.AddOptions<UploadOptions>()
    .Bind(builder.Configuration.GetSection(UploadOptions.SectionName))
    .ValidateDataAnnotations()
    .ValidateOnStart();

var jwtOptions = builder.Configuration
    .GetSection(JwtOptions.SectionName)
    .Get<JwtOptions>()
    ?? throw new InvalidOperationException("Jwt section missing.");

if (string.IsNullOrWhiteSpace(jwtOptions.SigningKey) ||
    Encoding.UTF8.GetByteCount(jwtOptions.SigningKey) < 32)
{
    throw new InvalidOperationException(
        "Jwt:SigningKey required (>=32 bytes). Development: dotnet user-secrets set \"Jwt:SigningKey\" \"...\"");
}

builder.Services.AddHttpContextAccessor();

// ==================== DATABASE ====================

var connectionString = builder.Configuration
    .GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException(
        "ConnectionStrings:DefaultConnection missing.");

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlServer(connectionString));

// ==================== CONTROLLERS ====================

builder.Services.AddControllers()
    .AddJsonOptions(o =>
        o.JsonSerializerOptions.Converters.Add(
            new JsonStringEnumConverter()));

builder.Services.AddEndpointsApiExplorer();

// ==================== SWAGGER ====================

builder.Services.AddSwaggerGen(options =>
{
    var xmlFile = $"{typeof(Program).Assembly.GetName().Name}.xml";

    options.IncludeXmlComments(
        Path.Combine(AppContext.BaseDirectory, xmlFile));

    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Description = "Paste access token only (no Bearer prefix).",
        Name = "Authorization",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT"
    });

    options.AddSecurityRequirement(document =>
        new OpenApiSecurityRequirement
        {
            [new OpenApiSecuritySchemeReference("Bearer", document)] = []
        });
});

// ==================== SERVICES ====================

builder.Services.AddSingleton<TokenService>();

builder.Services.AddScoped<IRepairRequestService, RepairRequestService>();

builder.Services.AddScoped<IWarrantyCardService, WarrantyCardService>();

builder.Services.AddScoped<RepairRequestAttachmentService>();

builder.Services.AddScoped<UserAvatarService>();

builder.Services.AddScoped<NotificationService>();

builder.Services.AddHostedService<WarrantyExpiryBackgroundService>();

// ==================== AUTHENTICATION ====================

builder.Services.AddAuthentication(
        JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;

        options.TokenValidationParameters =
            new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidIssuer = jwtOptions.Issuer,

                ValidateAudience = true,
                ValidAudience = jwtOptions.Audience,

                ValidateIssuerSigningKey = true,
                IssuerSigningKey = new SymmetricSecurityKey(
                    Encoding.UTF8.GetBytes(jwtOptions.SigningKey)),

                ValidateLifetime = true,

                ClockSkew = TimeSpan.FromSeconds(30),

                NameClaimType = "sub",
                RoleClaimType = "role"
            };
    });

// ==================== AUTHORIZATION ====================

builder.Services.AddAuthorization(options =>
{
    options.AddPolicy(Policies.AdminOnly,
        p => p.RequireRole(Roles.Admin));

    options.AddPolicy(Policies.AdminOrManager,
        p => p.RequireRole(
            Roles.Admin,
            Roles.Manager));

    options.AddPolicy(Policies.Staff,
        p => p.RequireRole(
            Roles.Admin,
            Roles.Manager,
            Roles.Receptionist));

    options.AddPolicy(Policies.InternalStaff,
        p => p.RequireRole(
            Roles.Admin,
            Roles.Manager,
            Roles.Receptionist,
            Roles.Technician));

    options.AddPolicy(Policies.CanManageUsers,
        p => p.RequireRole(
            Roles.Admin,
            Roles.Manager));

    options.AddPolicy(Policies.CanManageCatalog,
        p => p.RequireRole(
            Roles.Admin,
            Roles.Manager));

    options.AddPolicy(Policies.CanManageServiceCenters,
        p => p.RequireRole(
            Roles.Admin,
            Roles.Manager));

    options.AddPolicy(Policies.CanAssignTechnician,
        p => p.RequireRole(
            Roles.Admin,
            Roles.Manager,
            Roles.Receptionist));

    options.AddPolicy(Policies.CanManageBilling,
        p => p.RequireRole(
            Roles.Admin,
            Roles.Manager,
            Roles.Receptionist));
});

// ==================== HEALTH CHECK ====================

builder.Services.AddHealthChecks()
    .AddDbContextCheck<AppDbContext>("database");

// ==================== CORS ====================

builder.Services.AddCors(options =>
{
    options.AddPolicy("Frontend", policy =>
        policy.WithOrigins(
                "http://localhost:5173",
                "http://localhost:3000",
                "http://127.0.0.1:5173",
                "http://127.0.0.1:3000")
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials());
});

// ==================== BUILD APPLICATION ====================

var app = builder.Build();

// ==================== DATABASE MIGRATION ====================

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider
        .GetRequiredService<AppDbContext>();

    var connection = db.Database.GetDbConnection();

    Console.WriteLine();
    Console.WriteLine("========== DATABASE DEBUG ==========");
    Console.WriteLine($"Server: {connection.DataSource}");
    Console.WriteLine($"Database: {connection.Database}");
    Console.WriteLine($"Environment: {app.Environment.EnvironmentName}");

    try
    {
        var appliedMigrations =
            (await db.Database.GetAppliedMigrationsAsync())
            .ToList();

        var pendingMigrations =
            (await db.Database.GetPendingMigrationsAsync())
            .ToList();

        Console.WriteLine();
        Console.WriteLine("Applied migrations:");

        foreach (var migration in appliedMigrations)
        {
            Console.WriteLine($"  [APPLIED] {migration}");
        }

        Console.WriteLine();
        Console.WriteLine("Pending migrations:");

        foreach (var migration in pendingMigrations)
        {
            Console.WriteLine($"  [PENDING] {migration}");
        }

        const string legacyMigration =
            "20261004175209_ModelComplete";

        const string initialMigration =
            "20261128155556_InitialCreate";

        // Prevent recreating existing tables in legacy databases.
        if (appliedMigrations.Contains(legacyMigration) &&
            pendingMigrations.Contains(initialMigration))
        {
            throw new InvalidOperationException(
                "Legacy database detected. " +
                "InitialCreate migration must be reconciled " +
                "on a verified database copy before upgrading.");
        }

        Console.WriteLine();
        Console.WriteLine("Applying database migrations...");

        await db.Database.MigrateAsync();

        Console.WriteLine("Database migration completed.");

        if (app.Environment.IsDevelopment())
        {
            Console.WriteLine("Checking seed data...");

            await DatabaseSeeder.SeedAsync(db);

            Console.WriteLine("Database seeding completed.");
        }

        Console.WriteLine("Database initialization successful.");
    }
    catch (Exception ex)
    {
        Console.WriteLine();
        Console.WriteLine("========== DATABASE ERROR ==========");
        Console.WriteLine(ex.Message);
        Console.WriteLine("====================================");

        throw;
    }

    Console.WriteLine("====================================");
    Console.WriteLine();
}

// ==================== MIDDLEWARE ====================

app.UseMiddleware<ExceptionHandlingMiddleware>();
app.UseMiddleware<RequestTimingMiddleware>();

app.UseMiddleware<RequestTimingMiddleware>();

// ==================== SWAGGER UI ====================

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

if (!app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}

app.UseCors("Frontend");

// ==================== STATIC FILES ====================

// Public files in wwwroot, including default-avatar.svg.
app.UseStaticFiles();

// ==================== UPLOAD DIRECTORY ====================

var configuredUploadRoot =
    app.Configuration["Upload:RootPath"]
    ?? "App_Data/uploads";

var uploadRoot = Path.IsPathRooted(configuredUploadRoot)
    ? configuredUploadRoot
    : Path.Combine(
        app.Environment.ContentRootPath,
        configuredUploadRoot);

Directory.CreateDirectory(uploadRoot);

// Only expose public avatar files.

var avatarRoot = Path.Combine(
    uploadRoot,
    "avatars");

Directory.CreateDirectory(avatarRoot);

app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(avatarRoot),
    RequestPath = "/uploads/avatars"
});

// ==================== AUTHORIZATION PIPELINE ====================

app.UseAuthentication();

app.UseMiddleware<Warranty.Middlewares.ActiveUserMiddleware>();

app.UseAuthorization();

// ==================== ENDPOINTS ====================

app.MapControllers();

app.MapHealthChecks("/health");

// ==================== RUN APPLICATION ====================

app.Run();

public partial class Program;