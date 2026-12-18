using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;

public sealed record PurchaseReceived(PurchaseView Purchase, ReceiptResult Items);

/// <summary>
/// Receives a draft purchase into stock. It spans four modules (Purchasing purchase, Storefront warranty list,
/// Catalog spec schema, Retail stock), so it lives in Host per architecture decision 11.
/// </summary>
public sealed class PurchaseReceiptService(PurchaseService purchases, InventoryUnitService inventory, AssemblyService assemblies,
    StoreSettingsService settings, CategorySpecService categorySpecs, MoneyAccountService money, StockPhotoCopyService photoCopies)
{
    public async Task<PurchaseReceived> ReceiveAsync(Guid purchaseId, Guid actorId, CancellationToken cancellationToken)
    {
        var purchase = await purchases.GetDraftAsync(purchaseId, cancellationToken);
        var payKind = purchase.PayFromCash ? MoneyMethodOf(purchase.PaymentMethod) : null;
        if (purchase.PaidAmount > 0 && payKind is not null) await money.EnsureCanPayAsync(payKind, purchase.PaidAmount, cancellationToken);
        var warranties = await WarrantyChoice.LoadOptionsAsync(settings, cancellationToken);
        var lines = new List<ReceiptLine>();
        foreach (var line in purchase.Lines)
        {
            var (label, months) = WarrantyChoice.Resolve(warranties, line.WarrantyLabel);
            var specs = await categorySpecs.CheckValuesAsync(line.CategoryId, line.Specs, cancellationToken);
            lines.Add(new ReceiptLine(line.ModelName, line.Condition, line.Quantity, line.UnitCost, line.Price, line.CategoryId,
                line.ProductId, line.WithBoardExtra, line.AloneExtra, line.SerialNumber, line.PartnerPercent, label, months,
                line.HasBox, line.IsHidden, line.InternalNote, specs, line.PartnerId, line.BrandId));
        }
        var source = new ReceiptSource(purchase.Seller.Name, purchase.Seller.Kind, purchase.Kind, purchase.PurchaseDate);
        var hadReceiptBefore = await inventory.HasReceiptForPurchaseAsync(purchase.Id, cancellationToken);
        Guid? createdReceiptId = null;
        Guid? createdAssemblyId = null;
        var markedReceived = false;
        ReceiptResult receipt;
        PurchaseView received;
        try
        {
            receipt = await inventory.ReceiveAsync(new ReceiveRequest(purchase.Id, purchase.Notes, source, lines), actorId, cancellationToken);
            if (!hadReceiptBefore) createdReceiptId = receipt.ReceiptId;
            if (purchase.KeepAsBuild)
            {
                var unitIds = receipt.Items.SelectMany(item => item.Units).Select(unit => unit.Id).ToList();
                var build = await assemblies.CreateAssemblyAsync(new AssemblyCreateRequest(purchase.BuildName ?? $"PC {purchase.Code}", unitIds), cancellationToken: cancellationToken);
                createdAssemblyId = build.Id;
            }
            received = await purchases.MarkReceivedAsync(purchase.Id, createdAssemblyId, cancellationToken);
            markedReceived = true;
            if (purchase.PaidAmount > 0 && payKind is not null)
                await money.PayPurchaseAsync(purchase.Id, purchase.Code, payKind, purchase.PaidAmount, purchase.PurchaseDate, actorId, cancellationToken);
        }
        catch
        {
            if (markedReceived)
                try { await purchases.RevertToDraftAsync(purchase.Id, CancellationToken.None); } catch { /* preserve original */ }
            if (createdAssemblyId is Guid aid)
                try { await assemblies.RollbackDraftBuildAsync(aid, CancellationToken.None); } catch { /* preserve original */ }
            if (createdReceiptId is Guid rid)
                try { await inventory.RollbackUnreceivedReceiptAsync(rid, CancellationToken.None); } catch { /* preserve original */ }
            throw;
        }
        await CopyPhotosAsync(purchase.Lines, lines, receipt.Items, cancellationToken);
        return new PurchaseReceived(received, receipt);
    }

    /// <summary>Receipt items come in line order, merging identical-lot <c>New</c> lines into a single item.</summary>
    private async Task CopyPhotosAsync(IReadOnlyList<PurchaseLineView> lines, IReadOnlyList<ReceiptLine> receiptLines,
        IReadOnlyList<StockItemAdminView> items, CancellationToken cancellationToken)
    {
        var next = 0;
        var seenNewLots = new HashSet<string>(StringComparer.Ordinal);
        for (var i = 0; i < lines.Count; i++)
        {
            var line = lines[i];
            var lotKey = StockItemRules.NewLotSignature(receiptLines[i]);
            if (lotKey is not null && !seenNewLots.Add(lotKey)) continue;
            var count = StockItemRules.UnitsPerItem(line.Condition, line.Quantity).Count;
            var created = items.Skip(next).Take(count).Select(item => item.Id).ToList();
            next += count;
            if (line.CopyPhotosFromItemId is Guid sourceId) await photoCopies.CopyAsync(sourceId, created, cancellationToken);
        }
    }

    /// <summary>The money method the seller is paid with: cash and trade-in is paid in cash; a pure trade-in moves no money.</summary>
    private static string? MoneyMethodOf(string sellerMethod) => sellerMethod switch
    {
        SellerPaymentMethod.TradeIn => null,
        SellerPaymentMethod.CashAndTradeIn => SellerPaymentMethod.Cash,
        _ => sellerMethod
    };
}
