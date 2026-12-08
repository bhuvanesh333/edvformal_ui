import * as XLSX from 'xlsx';
import {
  CONNECTIVITY_RULE_COLUMNS,
  CONNECTIVITY_RULES_RUN_PATH,
  emptyConnectivityRuleRow,
  type ConnectivityRuleRow,
} from '@core/domain/models';
import { randomId } from '@shared/utils';

/** A spreadsheet cell is a string, number, boolean, or a `Date` — never an
 * arbitrary object — so this covers every shape SheetJS actually produces. */
const cellToText = (value: unknown): string => {
  if (value === undefined || value === null) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return '';
};

/** Column label -> field key, matched case-insensitively and ignoring the
 * "(path_delay)" style annotation some labels carry — an imported sheet only
 * needs to spell the plain name (`delay`, not `delay (path_delay)`). */
const FIELD_BY_HEADER = new Map(
  CONNECTIVITY_RULE_COLUMNS.flatMap((column) => {
    const bare = column.label
      .replace(/\s*\(.*\)\s*$/, '')
      .trim()
      .toLowerCase();
    return [
      [column.label.toLowerCase(), column.key],
      [bare, column.key],
      [column.key.toLowerCase(), column.key],
    ] as const;
  }),
);

/** Shared by every import path: a header row plus data rows, matched against
 * our known columns — anything unrecognised is ignored rather than rejected,
 * since an imported sheet may carry extra bookkeeping columns. */
const rowsFromSheetRows = (rows: readonly unknown[][]): ConnectivityRuleRow[] => {
  if (rows.length === 0) return [];

  const [headerRow, ...dataRows] = rows;
  const fieldByColumnIndex = headerRow.map((header) => FIELD_BY_HEADER.get(cellToText(header).toLowerCase()));

  return dataRows.map((dataRow, index) => {
    const row = emptyConnectivityRuleRow(`imported-${index}-${randomId()}`);
    const draft: Record<string, string> = { ...row };
    fieldByColumnIndex.forEach((field, columnIndex) => {
      if (!field) return;
      draft[field] = cellToText(dataRow[columnIndex]);
    });
    return draft as unknown as ConnectivityRuleRow;
  });
};

/**
 * Splits one CSV line into fields, honoring `{...}` grouping — the Tcl-list
 * convention `connectivity_rules.csv` uses to hold several signals in one
 * `src`/`dest` field (e.g. `{chip_top.ibe,chip_top.din,chip_top.obe}`) — as
 * an atomic field whose internal commas never split it, the same way
 * RFC4180 double-quotes protect a field's internal commas. SheetJS's CSV
 * parser only knows the latter, not the former: it read a braced group as
 * four separate columns, shearing every field after `dest` sideways by
 * three (`dest` truncated to `{chip_top.ibe`, `enable` showing what was
 * really the group's second member, and so on). Real RFC4180 double-quoting
 * is still honored too, so a file this app's own writer produced (which may
 * quote a field for an unrelated reason) round-trips as well.
 */
function splitConnectivityCsvLine(line: string): string[] {
  const fields: string[] = [];
  let field = '';
  let braceDepth = 0;
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field === '') {
      inQuotes = true;
      continue;
    }
    if (char === '{') braceDepth++;
    if (char === '}') braceDepth = Math.max(0, braceDepth - 1);
    if (char === ',' && braceDepth === 0) {
      fields.push(field);
      field = '';
      continue;
    }
    field += char;
  }
  fields.push(field);
  return fields;
}

const parseConnectivityCsvText = (text: string): string[][] =>
  text
    .split(/\r\n|\r|\n/)
    .filter((line) => line.length > 0)
    .map(splitConnectivityCsvLine);

/**
 * Reads a `.csv` or `.xlsx`/`.xls` file into rule rows.
 *
 * `.csv` goes through this module's own brace-aware line splitter, not
 * SheetJS — SheetJS's CSV parser has no concept of the `{...}` grouping this
 * format relies on (see `splitConnectivityCsvLine`). `.xlsx`/`.xls` has no
 * such ambiguity (cells are stored as discrete values, no delimiter to
 * confuse with a brace group's own commas), so that binary path still goes
 * through SheetJS as before.
 */
export async function importConnectivityRules(file: File): Promise<ConnectivityRuleRow[]> {
  if (/\.csv$/i.test(file.name)) {
    return parseConnectivityRulesCsv(await file.text());
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return [];

  const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], {
    header: 1,
    blankrows: false,
  });
  return rowsFromSheetRows(rows);
}

/**
 * Parses `.csv` text already in hand (read back from the project's own
 * `run/connectivity_rules.csv` rather than picked via a file input) into rule
 * rows — the auto-reload counterpart to `importConnectivityRules`.
 */
export function parseConnectivityRulesCsv(text: string): ConnectivityRuleRow[] {
  if (!text.trim()) return [];
  return rowsFromSheetRows(parseConnectivityCsvText(text));
}

const buildWorkbook = (rows: readonly ConnectivityRuleRow[]): XLSX.WorkBook => {
  const records = rows.map((row) =>
    Object.fromEntries(CONNECTIVITY_RULE_COLUMNS.map((column) => [column.label, row[column.key]])),
  );
  const sheet = XLSX.utils.json_to_sheet(records, {
    header: CONNECTIVITY_RULE_COLUMNS.map((column) => column.label),
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Connectivity Rules');
  return workbook;
};

/**
 * RFC4180-quotes one field — except a `{...}` group (this format's own
 * Tcl-list convention), which is written bare. SheetJS's own CSV writer
 * doesn't know that convention either: given a `dest` cell already holding
 * `{a,b,c}`, it sees embedded commas and wraps the whole thing in double
 * quotes on write. This app's own importer now understands that quoting
 * (`splitConnectivityCsvLine` above) so nothing would actually break on a
 * round-trip through this app alone — but the file this writes is also read
 * by the external `edvformal`/Tcl tooling that originates the bare-brace
 * convention in the first place, and a hand-authored `connectivity_rules.csv`
 * never carries quotes at all. Keeping the brace group bare matches what
 * that file has always looked like, rather than introducing a quoting style
 * only this app's own writer produces.
 */
function csvField(value: string): string {
  if (/^\{.*\}$/.test(value)) return value;
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

const connectivityRulesToCsvText = (rows: readonly ConnectivityRuleRow[]): string => {
  const header = CONNECTIVITY_RULE_COLUMNS.map((column) => csvField(column.label));
  const lines = rows.map((row) => CONNECTIVITY_RULE_COLUMNS.map((column) => csvField(row[column.key])));
  return [header, ...lines].map((fields) => fields.join(',')).join('\r\n') + '\r\n';
};

/** Writes the grid out as `.csv` or `.xlsx`, triggering a browser download.
 * `.xlsx` still goes through SheetJS — a real spreadsheet has no delimiter
 * for a brace group's commas to collide with. */
export function exportConnectivityRules(rows: readonly ConnectivityRuleRow[], format: 'csv' | 'xlsx'): void {
  const filename = `connectivity_rules.${format}`;
  if (format === 'xlsx') {
    XLSX.writeFile(buildWorkbook(rows), filename, { bookType: format });
    return;
  }

  const blob = new Blob([connectivityRulesToCsvText(rows)], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Canonical on-disk name for the grid's own copy in the project's `run/` folder. */
export const CONNECTIVITY_RULES_FILENAME = CONNECTIVITY_RULES_RUN_PATH.split('/').pop() as string;

/**
 * The grid rendered as a real `.csv` `File`, for handing to the workspace
 * files API rather than triggering a browser download — the "save a copy in
 * `run/`" counterpart to `exportConnectivityRules`. `run/run.tcl`'s own
 * `set_connectivity_file` points at this same path (see
 * `CONNECTIVITY_RULES_RUN_PATH`), so the check reads whatever the grid last
 * saved.
 */
export function connectivityRulesToFile(rows: readonly ConnectivityRuleRow[]): File {
  return new File([connectivityRulesToCsvText(rows)], CONNECTIVITY_RULES_FILENAME, { type: 'text/csv' });
}
