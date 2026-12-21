using HardwareStore.Common.Domain;

namespace HardwareStore.Modules.Storefront;

public sealed class StorefrontException(
    int statusCode,
    string message,
    IReadOnlyDictionary<string, string[]>? errors = null,
    IReadOnlyDictionary<string, object?>? extensions = null)
    : AppException(statusCode, message, errors, extensions);
