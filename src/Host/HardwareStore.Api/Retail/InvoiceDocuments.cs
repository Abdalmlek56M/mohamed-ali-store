using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;

/// <summary>Store identity printed on invoices and quotes (from the store settings); the frontend renders the watermark and the QR.</summary>
public sealed record InvoiceBranding(string StoreName, bool ShowBackgroundLogo, bool ShowWarrantyQr, string? TermsLine,
    IReadOnlyList<ContactLink> Contacts, string? PickupAddress, string? Email = null);

/// <summary>An invoice with the store branding, its public link and (when the QR is on) the warranty search link.</summary>
/// <paramref name="WarrantyEnabled"/> is off while the shop gives no warranty: the page hides the warranty column and QR.
public sealed record InvoiceDocument(InvoiceView Invoice, InvoiceBranding Branding, string InvoiceUrl, string? WarrantyLookupUrl, bool WarrantyEnabled);

public sealed record QuoteDocument(QuoteView Quote, InvoiceBranding Branding);

/// <summary>Builds the documents served by the invoice and quote endpoints.</summary>
public static class InvoiceDocuments
{
    public static InvoiceBranding Branding(StoreSettingsAdminView settings) => new(settings.StoreInfo.Name, settings.Invoice.ShowBackgroundLogo,
        settings.Invoice.ShowWarrantyQr, settings.Invoice.TermsLine, settings.ContactLinks.Links.Where(link => link.ShowOnInvoice).ToList(),
        settings.StoreInfo.PickupAddress, settings.StoreInfo.Email);

    /// <summary>
    /// What the invoice freezes about the store when issued (P08-DEC-02): its printed name, terms line, contact links, pickup address and
    /// display flags. Saved once at delivery so later settings edits do not rewrite issued invoices.
    /// </summary>
    public static InvoiceIssuerSnapshot IssuerSnapshotOf(StoreSettingsAdminView settings) => new(settings.StoreInfo.Name,
        settings.Invoice.ShowBackgroundLogo, settings.Invoice.ShowWarrantyQr, settings.Invoice.TermsLine,
        settings.ContactLinks.Links.Where(link => link.ShowOnInvoice).Select(link => new InvoiceIssuerContact(link.Platform, link.Value)).ToList(),
        settings.StoreInfo.PickupAddress, settings.StoreInfo.Email);

    /// <summary>Category names for the parts of an invoice (the part type), keyed by category id.</summary>
    public static async Task<IReadOnlyDictionary<Guid, string>> CategoryNamesAsync(TaxonomyService taxonomy, CancellationToken cancellationToken) =>
        (await taxonomy.GetCategoriesAsync(cancellationToken)).ToDictionary(category => category.Id, category => category.Name);

    /// <summary>
    /// Without <paramref name="includeContact"/> the phone is masked and the address removed; without <paramref name="includeSerials"/>
    /// the serial numbers are removed (the public link is the customer's own document and shows everything).
    /// Issued invoices keep the store identity, terms, contacts and part identity frozen at delivery (P08-DEC-02); payments, refunds,
    /// serial/warranty state and hiding still follow the current state and the viewer's permissions. Legacy invoices without a snapshot
    /// fall back to the current settings without inventing history.
    /// </summary>
    public static InvoiceDocument Build(InvoiceView invoice, StoreSettingsAdminView settings, OrderLinks links,
        IReadOnlyDictionary<Guid, string> categoryNames, bool warrantyOn, bool includeContact = true,
        bool includeSerials = true)
    {
        var exposePublicToken = includeContact && includeSerials;
        var issuer = invoice.IssuerSnapshot;
        var branding = issuer is null
            ? Branding(settings)
            : new InvoiceBranding(issuer.StoreName, issuer.ShowBackgroundLogo, issuer.ShowWarrantyQr, issuer.TermsLine,
                issuer.Contacts.Select(contact => new ContactLink { Platform = contact.Platform, Value = contact.Value, ShowOnInvoice = true }).ToList(),
                issuer.PickupAddress, issuer.Email);
        var shown = invoice with
        {
            PhoneNumber = includeContact ? invoice.PhoneNumber : WarrantyRules.MaskPhone(invoice.PhoneNumber),
            Address = includeContact ? invoice.Address : null,
            AccessToken = exposePublicToken ? invoice.AccessToken : "",
            IssuerSnapshot = null,
            Lines = invoice.Lines.Select(line => line with
            {
                Parts = line.Parts.Select(part =>
                {
                    var hasSerial = !string.IsNullOrWhiteSpace(part.SerialNumber) || part.SerialState == UnitSerialState.Present;
                    var serialState = !hasSerial
                        ? UnitSerialState.Missing
                        : (includeSerials ? UnitSerialState.Present : UnitSerialState.Redacted);
                    return part with
                    {
                        SerialNumber = includeSerials ? part.SerialNumber : null,
                        SerialState = serialState,
                        WarrantyLabel = warrantyOn ? part.WarrantyLabel : null,
                        WarrantyEndsAtUtc = warrantyOn ? part.WarrantyEndsAtUtc : null,
                        WarrantyStatus = warrantyOn ? part.WarrantyStatus : null,
                        Category = part.IdentityCaptured ? part.Category : part.Category ?? (part.CategoryId is Guid id && categoryNames.TryGetValue(id, out var name) ? name : null)
                    };
                }).ToList()
            }).ToList()
        };
        branding = branding with { ShowWarrantyQr = warrantyOn && branding.ShowWarrantyQr };
        return new InvoiceDocument(shown, branding, exposePublicToken ? links.InvoiceUrl(invoice.AccessToken) : "",
            branding.ShowWarrantyQr ? links.WarrantyLookupUrl() : null, warrantyOn);
    }
}
