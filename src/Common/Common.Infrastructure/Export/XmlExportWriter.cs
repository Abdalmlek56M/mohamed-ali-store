using System.Globalization;
using System.Text;
using System.Xml;
using HardwareStore.Common.Domain;

namespace HardwareStore.Common.Infrastructure.Export;

/// <summary>
/// Structured, self-documenting XML 1.0 report export:
/// branded root metadata (store identity, dataset, Cairo &amp; UTC timestamps, schema version, row/column counts),
/// explicit column schema definitions with inferred types, automatic numeric summary totals (sum, min, max, count),
/// and clean indexed <c>&lt;row&gt;</c> / typed <c>&lt;col&gt;</c> elements.
/// </summary>
public static class XmlExportWriter
{
    private const string StoreName = "Mohamed Ali Computer Store";
    private const string SchemaVersion = "2.0";
    private static readonly TimeZoneInfo CairoZone = ResolveCairoZone();

    public static byte[] Write(ExportTable table, string dataset, DateTimeOffset generatedAtUtc)
    {
        var cairoTime = TimeZoneInfo.ConvertTime(generatedAtUtc, CairoZone);
        var columnTypes = InferColumnTypes(table);
        var summaries = ComputeNumericSummaries(table);

        using var stream = new MemoryStream();
        using (var writer = XmlWriter.Create(stream, new XmlWriterSettings
        {
            Encoding = new UTF8Encoding(false),
            Indent = true,
            IndentChars = "  ",
            NewLineChars = "\n"
        }))
        {
            writer.WriteStartDocument();
            writer.WriteStartElement("export");
            writer.WriteAttributeString("dataset", dataset);
            writer.WriteAttributeString("store", StoreName);
            writer.WriteAttributeString("schemaVersion", SchemaVersion);
            writer.WriteAttributeString("generatedAtUtc",
                generatedAtUtc.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture));
            writer.WriteAttributeString("generatedAtCairo",
                cairoTime.ToString("yyyy-MM-dd HH:mm:ss zzz", CultureInfo.InvariantCulture));
            writer.WriteAttributeString("rowCount", table.Rows.Count.ToString(CultureInfo.InvariantCulture));
            writer.WriteAttributeString("columnCount", table.Columns.Count.ToString(CultureInfo.InvariantCulture));

            // Structured report metadata & column schema
            writer.WriteStartElement("metadata");
            writer.WriteElementString("storeName", StoreName);
            writer.WriteElementString("dataset", ExportText.ForXml(dataset));
            writer.WriteElementString("generatedAtUtc",
                generatedAtUtc.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture));
            writer.WriteElementString("generatedAtCairo",
                cairoTime.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture));
            writer.WriteElementString("totalRows", table.Rows.Count.ToString(CultureInfo.InvariantCulture));

            writer.WriteStartElement("columns");
            for (var index = 0; index < table.Columns.Count; index++)
            {
                writer.WriteStartElement("column");
                writer.WriteAttributeString("index", (index + 1).ToString(CultureInfo.InvariantCulture));
                writer.WriteAttributeString("name", ExportText.ForXml(table.Columns[index]));
                writer.WriteAttributeString("type", columnTypes[index]);
                writer.WriteEndElement();
            }
            writer.WriteEndElement(); // </columns>

            if (summaries.Count > 0)
            {
                writer.WriteStartElement("summary");
                foreach (var metric in summaries)
                {
                    writer.WriteStartElement("metric");
                    writer.WriteAttributeString("column", ExportText.ForXml(metric.Column));
                    writer.WriteAttributeString("count", metric.Count.ToString(CultureInfo.InvariantCulture));
                    writer.WriteAttributeString("sum", metric.Sum.ToString(CultureInfo.InvariantCulture));
                    writer.WriteAttributeString("min", metric.Min.ToString(CultureInfo.InvariantCulture));
                    writer.WriteAttributeString("max", metric.Max.ToString(CultureInfo.InvariantCulture));
                    writer.WriteEndElement();
                }
                writer.WriteEndElement(); // </summary>
            }

            writer.WriteEndElement(); // </metadata>

            // Record rows (direct children of <export> for seamless XPath & backward compatibility)
            for (var rowIndex = 0; rowIndex < table.Rows.Count; rowIndex++)
            {
                var row = table.Rows[rowIndex];
                writer.WriteStartElement("row");
                writer.WriteAttributeString("index", (rowIndex + 1).ToString(CultureInfo.InvariantCulture));
                for (var index = 0; index < table.Columns.Count; index++)
                {
                    var cell = index < row.Count ? row[index] : ExportCell.Empty;
                    var text = ExportText.ForXml(cell.AsText());
                    writer.WriteStartElement("col");
                    writer.WriteAttributeString("name", ExportText.ForXml(table.Columns[index]));
                    writer.WriteAttributeString("type", CellType(cell));
                    writer.WriteString(text);
                    writer.WriteEndElement();
                }
                writer.WriteEndElement(); // </row>
            }

            writer.WriteEndElement(); // </export>
        }
        return stream.ToArray();
    }

    private static string CellType(ExportCell cell) => cell switch
    {
        ExportCell.NumberCell => "number",
        _ when cell.AsText().Length == 0 => "empty",
        _ => "text"
    };

    private static string[] InferColumnTypes(ExportTable table)
    {
        var types = new string[table.Columns.Count];
        for (var c = 0; c < table.Columns.Count; c++)
        {
            var hasNumber = false;
            var hasText = false;
            foreach (var row in table.Rows)
            {
                if (c >= row.Count) continue;
                var cell = row[c];
                if (cell is ExportCell.NumberCell) hasNumber = true;
                else if (cell.AsText().Length > 0) hasText = true;
            }
            types[c] = hasNumber && !hasText ? "number" : "text";
        }
        return types;
    }

    private static List<NumericMetric> ComputeNumericSummaries(ExportTable table)
    {
        var results = new List<NumericMetric>();
        for (var c = 0; c < table.Columns.Count; c++)
        {
            var count = 0;
            var sum = 0m;
            var min = decimal.MaxValue;
            var max = decimal.MinValue;
            foreach (var row in table.Rows)
            {
                if (c >= row.Count || row[c] is not ExportCell.NumberCell number) continue;
                count++;
                sum += number.Value;
                if (number.Value < min) min = number.Value;
                if (number.Value > max) max = number.Value;
            }
            if (count > 0)
                results.Add(new NumericMetric(table.Columns[c], count, Math.Round(sum, 2), min, max));
        }
        return results;
    }

    private static TimeZoneInfo ResolveCairoZone()
    {
        foreach (var id in new[] { "Africa/Cairo", "Egypt Standard Time" })
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById(id); }
            catch (TimeZoneNotFoundException) { }
        }
        return TimeZoneInfo.Utc;
    }

    private sealed record NumericMetric(string Column, int Count, decimal Sum, decimal Min, decimal Max);
}
