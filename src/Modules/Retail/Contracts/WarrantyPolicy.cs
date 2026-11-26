namespace HardwareStore.Modules.Retail;

/// <summary>The one place that answers "does the shop give a warranty right now?" (the host reads it from the store settings).</summary>
public interface IWarrantyPolicy
{
    Task<bool> IsEnabledAsync(CancellationToken cancellationToken = default);
}
