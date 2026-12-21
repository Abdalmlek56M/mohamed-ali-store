using System.Text.Json;

namespace HardwareStore.Modules.Retail;

/// <summary>What one sold unit is printed as on the invoice: its code, name, condition and catalog category, frozen at delivery (P08-DEC-02).</summary>
internal sealed record InvoicePartSnapshot(string Code, string Name, string Condition, Guid? CategoryId, string? CategoryName,
    Guid? CatalogProductId = null);

/// <summary>Json (de)serialization of the issuance snapshots stored in the invoice jsonb columns.</summary>
internal static class InvoiceSnapshots
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    public static string SerializeIssuer(InvoiceIssuerSnapshot issuer) => JsonSerializer.Serialize(issuer, Options);

    public static InvoiceIssuerSnapshot? ReadIssuer(string? json) =>
        string.IsNullOrWhiteSpace(json) ? null : JsonSerializer.Deserialize<InvoiceIssuerSnapshot>(json, Options);

    public static string SerializePart(InvoicePartSnapshot part) => JsonSerializer.Serialize(part, Options);

    public static InvoicePartSnapshot? ReadPart(string? json) =>
        string.IsNullOrWhiteSpace(json) ? null : JsonSerializer.Deserialize<InvoicePartSnapshot>(json, Options);
}
