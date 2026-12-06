
# Backend guidance

## Current implementation

This project uses .NET 10, ASP.NET Core, Entity Framework Core
and SQL Server.

Implemented areas include:

- Authentication, user profiles and refresh-token rotation.
- Products, categories and warranty cards.
- Repair requests, status history, parts and attachments.
- Service centers, invoices and payments.
- Notifications and customer feedback.
- Dashboard reports and warranty-expiry notifications.
- AuditLog recording and audit-log management APIs.

The EF model is defined in `Data/AppDbContext.cs`.

API controllers are located in:
`Warranty/Controllers/Important/`

Business services are located in:
`Warranty/Services/`

Middleware components are located in:
`Warranty/Middlewares/`

Keep documentation aligned with the actual implementation.

## AuditLog

AuditLog is implemented.

- Entity: `Warranty/Models/Complete/AuditLog.cs`
- DbSet: `AppDbContext.AuditLogs`
- Controller: `Warranty/Controllers/Important/AuditLogsController.cs`
- Database migration: `20261204172751_AddAuditLogs`

Do not assume that AuditLog is absent.

Never record passwords, password hashes, refresh tokens,
access tokens or other sensitive authentication data.

UserName must not exceed 150 characters.
UserAgent must not exceed 500 characters.

Do not silently truncate audit information.

## Database changes

- Use EF Core migrations for schema changes.
- Never edit or remove migrations already applied to a database.
- Keep entity configuration and migrations synchronized.
- Preserve existing foreign-key relationships and unique constraints.
- Validate input before saving data.
- Handle SQL Server unique constraint violations appropriately.
- Use transactions when multiple business operations must succeed together.

## Security

- Never commit credentials or connection strings containing secrets.
- Never commit password hashes, refresh tokens or database dumps.
- Verify authorization and ownership before modifying records.
- Do not expose internal exception details in production.
- Keep development seed accounts synchronized with
  `Data/DatabaseSeeder.cs`.

## Testing

After changing backend code, run:

1. `dotnet build`
2. `dotnet test`
3. Relevant API integration tests.

Do not claim that a feature is tested unless the tests
have actually been executed.
