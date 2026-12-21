using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;

/// <summary>Proof that this browser received a guest receipt. This cookie is scoped to the request submission route.</summary>
internal sealed class GuestRequestReceipts(HttpContext context, IDataProtectionProvider dataProtection, IWebHostEnvironment environment)
{
    private const string CookieName = "mas-guest-request-receipts";
    private const int MaxReceipts = 16;
    private const int MaxCookieLength = 1024;
    private readonly IDataProtector protector = dataProtection.CreateProtector("Storefront.GuestRequestReceipts.v1");

    public string[] Read()
    {
        if (!context.Request.Cookies.TryGetValue(CookieName, out var cookie) || cookie.Length > MaxCookieLength) return [];
        try { return protector.Unprotect(cookie).Split('\n'); }
        catch (CryptographicException) { return []; }
    }

    public void Remember(string code, string[] priorReceipts)
    {
        if (priorReceipts.Contains(code, StringComparer.Ordinal)) return;
        var receipts = priorReceipts.TakeLast(MaxReceipts - 1).Append(code);
        context.Response.Cookies.Append(CookieName, protector.Protect(string.Join("\n", receipts)), new CookieOptions
        {
            Path = "/api/v1/requests",
            HttpOnly = true,
            SameSite = SameSiteMode.Lax,
            Secure = !environment.IsDevelopment() || context.Request.IsHttps
        });
    }
}
