using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authentication;
using HardwareStore.Modules.Retail;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

public static partial class RetailEndpoints
{
    private static async Task<Ok<IReadOnlyList<StaffPayrollRosterRow>>> ListPayrollRosterAsync(
        HttpContext context,
        IdentityAdministrationService identity,
        StaffPayrollService payroll,
        TimeZoneInfo businessZone,
        CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        var staffUsers = (await identity.GetPayrollStaffAsync(ct))
            .OrderByDescending(u => u.IsActive)
            .ThenBy(u => u.FullName, StringComparer.OrdinalIgnoreCase)
            .ToList();
        var profiles = await payroll.ListProfilesAsync(businessZone, ct);
        var rows = staffUsers.Select(u => new StaffPayrollRosterRow(
            u.Id, u.FullName, u.Email, u.PhoneNumber, u.IsActive, u.RoleCodes,
            profiles.GetValueOrDefault(u.Id))).ToList();
        return TypedResults.Ok<IReadOnlyList<StaffPayrollRosterRow>>(rows);
    }

    private static async Task<AdminIdentityUser> RequireStaffUserAsync(IdentityAdministrationService identity, Guid userId, CancellationToken ct)
    {
        var user = await identity.GetUserAsync(userId, ct)
            ?? throw new RetailException(404, "Staff user was not found.");
        var isStaff = user.RoleCodes.Any(code => !string.Equals(code, "Customer", StringComparison.OrdinalIgnoreCase));
        if (!isStaff)
            throw new RetailException(400, "Payroll profiles and salary payments are only allowed for staff accounts.");
        return user;
    }

    private static async Task<Ok<StaffSalaryView>> UpsertStaffSalaryAsync(
        Guid userId,
        StaffSalaryBody body,
        HttpContext context,
        IdentityAdministrationService identity,
        StaffPayrollService payroll,
        TimeZoneInfo businessZone,
        CancellationToken ct)
    {
        var user = await RequireStaffUserAsync(identity, userId, ct);
        if (body.AutoPostMonthly)
        {
            if (!context.HasPermission("Finance.Disburse") || !context.HasPermission("Finance.ViewVaults"))
                throw new RetailException(403, "Access denied.");
            if (!user.IsActive)
                throw new RetailException(409, "Cannot pay a salary to an inactive staff account.");
            await context.RequestServices.GetRequiredService<StepUpService>().ConfirmAsync(
                context.RequireUserId(), context.Request.Headers[StepUpService.HeaderName].ToString(), ct);
        }
        var request = new StaffSalaryUpsertRequest(
            user.FullName, body.JobTitle, body.BaseMonthlySalary, body.PayDayOfMonth,
            body.DefaultMoneyAccountId, body.AutoPostMonthly, body.HiredAt, body.Notes, body.IsActive);
        return TypedResults.Ok(await payroll.UpsertSalaryAsync(userId, request, context.RequireUserId(), businessZone, ct));
    }

    private static async Task<Ok<StaffPayrollPaymentView>> PayStaffSalaryAsync(
        Guid userId,
        StaffPayrollPayBody body,
        HttpContext context,
        IdentityAdministrationService identity,
        StaffPayrollService payroll,
        TimeZoneInfo businessZone,
        CancellationToken ct)
    {
        var user = await RequireStaffUserAsync(identity, userId, ct);
        if (!user.IsActive)
            throw new RetailException(409, "Cannot pay a salary to an inactive staff account.");
        var request = new StaffPayrollPayRequest(
            user.FullName, body.PayrollMonth, body.BaseAmount, body.BonusAmount,
            body.DeductionAmount, body.MoneyAccountId, body.Note);
        return TypedResults.Ok(await payroll.PaySalaryAsync(userId, request, context.RequireUserId(), businessZone, ct));
    }

    private static async Task<Ok<IReadOnlyList<StaffPayrollPaymentView>>> ListStaffPayrollPaymentsAsync(
        Guid userId,
        HttpContext context,
        StaffPayrollService payroll,
        CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        return TypedResults.Ok(await payroll.ListPaymentsAsync(userId, ct));
    }
}

public sealed record StaffPayrollRosterRow(
    Guid UserAccountId,
    string FullName,
    string Email,
    string? PhoneNumber,
    bool IsActive,
    IReadOnlyList<string> RoleCodes,
    StaffSalaryView? Salary);

public sealed record StaffSalaryBody(
    string? JobTitle,
    decimal BaseMonthlySalary,
    int PayDayOfMonth = 1,
    Guid? DefaultMoneyAccountId = null,
    bool AutoPostMonthly = false,
    DateOnly? HiredAt = null,
    string? Notes = null,
    bool IsActive = true);

public sealed record StaffPayrollPayBody(
    DateOnly PayrollMonth,
    decimal BaseAmount,
    decimal BonusAmount = 0m,
    decimal DeductionAmount = 0m,
    Guid? MoneyAccountId = null,
    string? Note = null);
