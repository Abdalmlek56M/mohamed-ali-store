using HardwareStore.Common.Domain;

/// <summary>A Host-level request problem (missing upload, oversized body, unsupported filter value, structured permission denial) mapped to ProblemDetails like any <see cref="AppException"/>.</summary>
public sealed class ApiProblemException(int statusCode, string message, IReadOnlyDictionary<string, string[]>? errors = null,
    IReadOnlyDictionary<string, object?>? extensions = null)
    : AppException(statusCode, message, errors, extensions);
