using System.Globalization;
using System.IO.Compression;
using System.Security;
using System.Text;
using HardwareStore.Common.Domain;

namespace HardwareStore.Common.Infrastructure.Export;

/// <summary>
/// Executive-grade OpenXML (.xlsx) workbook generator:
/// branded navy title &amp; metadata banner, brand-blue frozen header with AutoFilter,
/// auto-fitted column widths, alternating zebra striping, crisp borders, formatted numbers,
/// right-to-left Arabic-ready sheet layout, and an automatic numeric totals row.
/// Inline strings are never evaluated as formulas, so no CSV-style escaping is required.
/// </summary>
public static class XlsxExportWriter
{
    private const string MainNamespace = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private const string RelationshipNamespace = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private const string PackageRelationshipNamespace = "http://schemas.openxmlformats.org/package/2006/relationships";
    private const string Declaration = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>";
    private const string StoreTitle = "Mohamed Ali Computer Store";

    private static readonly TimeZoneInfo CairoZone = ResolveCairoZone();

    // Style indices matching BuildStylesXml():
    private const int StyleBody = 0;
    private const int StyleBannerTitle = 1;
    private const int StyleBannerMeta = 2;
    private const int StyleHeader = 3;
    private const int StyleZebra = 4;
    private const int StyleNumber = 5;
    private const int StyleNumberZebra = 6;
    private const int StyleTotalLabel = 7;
    private const int StyleTotalNumber = 8;

    public static byte[] Write(ExportTable table) => Write(table, dataset: null, generatedAtUtc: null);

    public static byte[] Write(ExportTable table, string? dataset, DateTimeOffset? generatedAtUtc)
    {
        var sheetName = SanitizeSheetName(string.IsNullOrWhiteSpace(dataset) ? "Export" : FormatDatasetTitle(dataset));
        using var stream = new MemoryStream();
        using (var package = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            Add(package, "[Content_Types].xml",
                "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">" +
                "<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>" +
                "<Default Extension=\"xml\" ContentType=\"application/xml\"/>" +
                "<Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/>" +
                "<Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/>" +
                "<Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>" +
                "</Types>");
            Add(package, "_rels/.rels",
                $"<Relationships xmlns=\"{PackageRelationshipNamespace}\">" +
                $"<Relationship Id=\"rId1\" Type=\"{RelationshipNamespace}/officeDocument\" Target=\"xl/workbook.xml\"/>" +
                "</Relationships>");
            Add(package, "xl/workbook.xml",
                $"<workbook xmlns=\"{MainNamespace}\" xmlns:r=\"{RelationshipNamespace}\">" +
                $"<sheets><sheet name=\"{Escape(sheetName)}\" sheetId=\"1\" r:id=\"rId1\"/></sheets></workbook>");
            Add(package, "xl/_rels/workbook.xml.rels",
                $"<Relationships xmlns=\"{PackageRelationshipNamespace}\">" +
                $"<Relationship Id=\"rId1\" Type=\"{RelationshipNamespace}/worksheet\" Target=\"worksheets/sheet1.xml\"/>" +
                $"<Relationship Id=\"rId2\" Type=\"{RelationshipNamespace}/styles\" Target=\"styles.xml\"/>" +
                "</Relationships>");
            Add(package, "xl/styles.xml", BuildStylesXml());
            Add(package, "xl/worksheets/sheet1.xml", BuildSheetXml(table, dataset, generatedAtUtc));
        }
        return stream.ToArray();
    }

    private static string BuildStylesXml() =>
        $"<styleSheet xmlns=\"{MainNamespace}\">" +
        "<numFmts count=\"1\">" +
        "<numFmt numFmtId=\"164\" formatCode=\"#,##0.##\"/>" +
        "</numFmts>" +
        "<fonts count=\"4\">" +
        "<font><sz val=\"11\"/><color rgb=\"FF131C29\"/><name val=\"Calibri\"/></font>" +
        "<font><b/><sz val=\"14\"/><color rgb=\"FFFFFFFF\"/><name val=\"Calibri\"/></font>" +
        "<font><i/><sz val=\"10\"/><color rgb=\"FF0C3B6E\"/><name val=\"Calibri\"/></font>" +
        "<font><b/><sz val=\"11\"/><color rgb=\"FFFFFFFF\"/><name val=\"Calibri\"/></font>" +
        "</fonts>" +
        "<fills count=\"6\">" +
        "<fill><patternFill patternType=\"none\"/></fill>" +
        "<fill><patternFill patternType=\"gray125\"/></fill>" +
        "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FF0A1422\"/></patternFill></fill>" +
        "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FFEAF4FF\"/></patternFill></fill>" +
        "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FF0A74E0\"/></patternFill></fill>" +
        "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FFF4F6F9\"/></patternFill></fill>" +
        "</fills>" +
        "<borders count=\"4\">" +
        "<border><left style=\"thin\"><color rgb=\"FFD8DFE8\"/></left><right style=\"thin\"><color rgb=\"FFD8DFE8\"/></right><top style=\"thin\"><color rgb=\"FFD8DFE8\"/></top><bottom style=\"thin\"><color rgb=\"FFD8DFE8\"/></bottom></border>" +
        "<border><bottom style=\"medium\"><color rgb=\"FF0A74E0\"/></bottom></border>" +
        "<border><left style=\"thin\"><color rgb=\"FF075BB3\"/></left><right style=\"thin\"><color rgb=\"FF075BB3\"/></right><top style=\"thin\"><color rgb=\"FF075BB3\"/></top><bottom style=\"medium\"><color rgb=\"FF0A1422\"/></bottom></border>" +
        "<border><left style=\"thin\"><color rgb=\"FFBAC5D3\"/></left><right style=\"thin\"><color rgb=\"FFBAC5D3\"/></right><top style=\"medium\"><color rgb=\"FF0A1422\"/></top><bottom style=\"double\"><color rgb=\"FF0A1422\"/></bottom></border>" +
        "</borders>" +
        "<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs>" +
        "<cellXfs count=\"9\">" +
        // 0: Body text
        "<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyBorder=\"1\" applyAlignment=\"1\"><alignment vertical=\"center\" wrapText=\"1\"/></xf>" +
        // 1: Banner Title (Navy fill, bold white 14pt)
        "<xf numFmtId=\"0\" fontId=\"1\" fillId=\"2\" borderId=\"0\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\" applyAlignment=\"1\"><alignment vertical=\"center\" horizontal=\"general\"/></xf>" +
        // 2: Banner Meta (Soft brand blue, italic navy)
        "<xf numFmtId=\"0\" fontId=\"2\" fillId=\"3\" borderId=\"1\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment vertical=\"center\"/></xf>" +
        // 3: Column Header (Brand blue, bold white)
        "<xf numFmtId=\"0\" fontId=\"3\" fillId=\"4\" borderId=\"2\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment vertical=\"center\" horizontal=\"center\" wrapText=\"1\"/></xf>" +
        // 4: Zebra body text
        "<xf numFmtId=\"0\" fontId=\"0\" fillId=\"5\" borderId=\"0\" xfId=\"0\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment vertical=\"center\" wrapText=\"1\"/></xf>" +
        // 5: Number odd row
        "<xf numFmtId=\"164\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment vertical=\"center\" horizontal=\"right\"/></xf>" +
        // 6: Number zebra even row
        "<xf numFmtId=\"164\" fontId=\"0\" fillId=\"5\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment vertical=\"center\" horizontal=\"right\"/></xf>" +
        // 7: Totals label
        "<xf numFmtId=\"0\" fontId=\"0\" fillId=\"3\" borderId=\"3\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment vertical=\"center\"/></xf>" +
        // 8: Totals number
        "<xf numFmtId=\"164\" fontId=\"0\" fillId=\"3\" borderId=\"3\" xfId=\"0\" applyNumberFormat=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment vertical=\"center\" horizontal=\"right\"/></xf>" +
        "</cellXfs>" +
        "</styleSheet>";

    private static string BuildSheetXml(ExportTable table, string? dataset, DateTimeOffset? generatedAtUtc)
    {
        var hasBanner = !string.IsNullOrWhiteSpace(dataset);
        var headerRowNumber = hasBanner ? 3 : 1;
        var columnCount = Math.Max(1, table.Columns.Count);
        var lastCol = ColumnName(columnCount - 1);

        var sheet = new StringBuilder($"<worksheet xmlns=\"{MainNamespace}\">");

        // Freeze header rows and enable right-to-left sheet layout
        sheet.Append("<sheetViews><sheetView rightToLeft=\"1\" tabSelected=\"1\" workbookViewId=\"0\">");
        if (table.Columns.Count > 0)
        {
            sheet.Append($"<pane ySplit=\"{headerRowNumber}\" topLeftCell=\"A{headerRowNumber + 1}\" activePane=\"bottomLeft\" state=\"frozen\"/>");
        }
        sheet.Append("</sheetView></sheetViews>");
        sheet.Append("<sheetFormatPr defaultRowHeight=\"21\"/>");

        // Auto-fit column widths from header & cell content
        if (table.Columns.Count > 0)
        {
            sheet.Append("<cols>");
            for (var c = 0; c < table.Columns.Count; c++)
            {
                var maxLen = Math.Max(10, table.Columns[c].Length + 4);
                var sampleLimit = Math.Min(table.Rows.Count, 400);
                for (var r = 0; r < sampleLimit; r++)
                {
                    if (c < table.Rows[r].Count)
                    {
                        var text = table.Rows[r][c].AsText();
                        var lineLen = text.Contains('\n')
                            ? text.Split('\n').Max(l => l.Length)
                            : text.Length;
                        if (lineLen + 3 > maxLen) maxLen = lineLen + 3;
                    }
                }
                var width = Math.Clamp(maxLen * 1.15, 12, 48);
                sheet.Append($"<col min=\"{c + 1}\" max=\"{c + 1}\" width=\"{width.ToString("0.0", CultureInfo.InvariantCulture)}\" customWidth=\"1\"/>");
            }
            sheet.Append("</cols>");
        }

        sheet.Append("<sheetData>");

        var currentRow = 1;
        if (hasBanner)
        {
            var title = $"{StoreTitle} — {FormatDatasetTitle(dataset!)}";
            var cairoTime = TimeZoneInfo.ConvertTime(generatedAtUtc ?? DateTimeOffset.UtcNow, CairoZone)
                .ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture);
            var meta = $"Generated (Cairo): {cairoTime}   |   Records: {table.Rows.Count.ToString("N0", CultureInfo.InvariantCulture)}";

            sheet.Append("<row r=\"1\" ht=\"30\" customHeight=\"1\">");
            AppendInlineStringCell(sheet, "A1", title, StyleBannerTitle);
            for (var c = 1; c < columnCount; c++)
                sheet.Append($"<c r=\"{ColumnName(c)}1\" s=\"{StyleBannerTitle}\"/>");
            sheet.Append("</row>");

            sheet.Append("<row r=\"2\" ht=\"22\" customHeight=\"1\">");
            AppendInlineStringCell(sheet, "A2", meta, StyleBannerMeta);
            for (var c = 1; c < columnCount; c++)
                sheet.Append($"<c r=\"{ColumnName(c)}2\" s=\"{StyleBannerMeta}\"/>");
            sheet.Append("</row>");

            currentRow = 3;
        }

        // Column header row
        sheet.Append($"<row r=\"{currentRow}\" ht=\"26\" customHeight=\"1\">");
        for (var c = 0; c < table.Columns.Count; c++)
            AppendInlineStringCell(sheet, ColumnName(c) + currentRow, table.Columns[c], StyleHeader);
        sheet.Append("</row>");
        currentRow++;

        // Data rows + track summable numeric columns
        var numericSums = new decimal[table.Columns.Count];
        var numericCounts = new int[table.Columns.Count];

        for (var r = 0; r < table.Rows.Count; r++)
        {
            var rowCells = table.Rows[r];
            var zebra = r % 2 == 1;
            sheet.Append($"<row r=\"{currentRow}\">");
            for (var c = 0; c < rowCells.Count; c++)
            {
                var reference = ColumnName(c) + currentRow;
                var cell = rowCells[c];
                if (cell is ExportCell.NumberCell numberCell)
                {
                    if (c < numericSums.Length)
                    {
                        numericSums[c] += numberCell.Value;
                        numericCounts[c]++;
                    }
                    var style = zebra ? StyleNumberZebra : StyleNumber;
                    sheet.Append($"<c r=\"{reference}\" s=\"{style}\"><v>{cell.AsText()}</v></c>");
                }
                else if (cell.AsText() is { Length: > 0 } text)
                {
                    var style = zebra ? StyleZebra : StyleBody;
                    AppendInlineStringCell(sheet, reference, text, style);
                }
            }
            sheet.Append("</row>");
            currentRow++;
        }

        var lastDataRow = currentRow - 1;

        // Totals footer row when banner mode is active and at least one summable numeric column exists
        if (hasBanner && table.Rows.Count > 0 && table.Columns.Count > 0)
        {
            var hasAnySummable = false;
            for (var c = 0; c < table.Columns.Count; c++)
            {
                if (numericCounts[c] > 0 && IsSummableColumn(table.Columns[c]))
                {
                    hasAnySummable = true;
                    break;
                }
            }

            if (hasAnySummable)
            {
                sheet.Append($"<row r=\"{currentRow}\" ht=\"24\" customHeight=\"1\">");
                AppendInlineStringCell(sheet, $"A{currentRow}", $"Total ({table.Rows.Count})", StyleTotalLabel);
                for (var c = 1; c < table.Columns.Count; c++)
                {
                    var reference = ColumnName(c) + currentRow;
                    if (numericCounts[c] > 0 && IsSummableColumn(table.Columns[c]))
                    {
                        sheet.Append($"<c r=\"{reference}\" s=\"{StyleTotalNumber}\"><v>{numericSums[c].ToString(CultureInfo.InvariantCulture)}</v></c>");
                    }
                    else
                    {
                        sheet.Append($"<c r=\"{reference}\" s=\"{StyleTotalLabel}\"/>");
                    }
                }
                sheet.Append("</row>");
            }
        }

        sheet.Append("</sheetData>");

        // AutoFilter on header + data rows
        if (table.Columns.Count > 0 && lastDataRow >= headerRowNumber)
        {
            sheet.Append($"<autoFilter ref=\"A{headerRowNumber}:{lastCol}{lastDataRow}\"/>");
        }

        // Merge banner rows across all columns
        if (hasBanner && columnCount > 1)
        {
            sheet.Append("<mergeCells count=\"2\">")
                .Append($"<mergeCell ref=\"A1:{lastCol}1\"/>")
                .Append($"<mergeCell ref=\"A2:{lastCol}2\"/>")
                .Append("</mergeCells>");
        }

        // Landscape A4 fit-to-1-page-wide print setup
        sheet.Append("<pageSetup paperSize=\"9\" orientation=\"landscape\" fitToWidth=\"1\" fitToHeight=\"0\"/>");
        sheet.Append("</worksheet>");
        return sheet.ToString();
    }

    private static void AppendInlineStringCell(StringBuilder sheet, string reference, string text, int style)
    {
        sheet.Append($"<c r=\"{reference}\" s=\"{style}\" t=\"inlineStr\"><is><t xml:space=\"preserve\">")
            .Append(Escape(ExportText.ForXml(text)))
            .Append("</t></is></c>");
    }

    private static bool IsSummableColumn(string column)
    {
        var lower = column.Trim().ToLowerInvariant();
        if (lower.Contains("id") || lower.Contains("code") || lower.Contains("phone") || lower.Contains("serial") ||
            lower.Contains("percent") || lower.Contains("rate") || lower.Contains("months") || lower.Contains("version"))
            return false;
        return lower.Contains("total") || lower.Contains("amount") || lower.Contains("price") || lower.Contains("cost") ||
               lower.Contains("subtotal") || lower.Contains("fee") || lower.Contains("discount") || lower.Contains("deposit") ||
               lower.Contains("paid") || lower.Contains("due") || lower.Contains("balance") || lower.Contains("profit") ||
               lower.Contains("revenue") || lower.Contains("refund") || lower.Contains("qty") || lower.Contains("quantity") ||
               lower.Contains("available") || lower.Contains("sold") || lower.Contains("reserved") || lower.Contains("count") ||
               lower.Contains("expected") || lower.Contains("scanned") || lower.Contains("missing") || lower.Contains("variance");
    }

    private static string FormatDatasetTitle(string dataset) =>
        string.Join(' ', dataset.Split(['-', '_'], StringSplitOptions.RemoveEmptyEntries)
            .Select(word => char.ToUpperInvariant(word[0]) + word[1..]));

    private static string SanitizeSheetName(string name)
    {
        var invalid = new[] { ':', '\\', '/', '?', '*', '[', ']' };
        var clean = new string(name.Where(ch => !invalid.Contains(ch)).ToArray()).Trim();
        if (string.IsNullOrEmpty(clean)) clean = "Export";
        return clean.Length > 31 ? clean[..31] : clean;
    }

    private static string Escape(string text) => SecurityElement.Escape(text) ?? string.Empty;

    private static TimeZoneInfo ResolveCairoZone()
    {
        foreach (var id in new[] { "Africa/Cairo", "Egypt Standard Time" })
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById(id); }
            catch (TimeZoneNotFoundException) { }
        }
        return TimeZoneInfo.Utc;
    }

    /// <summary>Spreadsheet column letters: 0 = A, 25 = Z, 26 = AA.</summary>
    private static string ColumnName(int index)
    {
        var name = string.Empty;
        for (var number = index + 1; number > 0; number = (number - 1) / 26)
            name = (char)('A' + (number - 1) % 26) + name;
        return name;
    }

    private static void Add(ZipArchive package, string path, string content)
    {
        using var writer = new StreamWriter(package.CreateEntry(path).Open(), new UTF8Encoding(false));
        writer.Write(Declaration + content);
    }
}
