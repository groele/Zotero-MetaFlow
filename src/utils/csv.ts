/** Detect delimiters outside quoted fields in the first CSV record. */
export function detectCSVDelimiter(text: string): string {
  const counts = new Map([[",", 0], [";", 0], ["\t", 0], ["|", 0]]);
  let quoted = false;
  const input = text.trimStart();
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (char === "\"") {
      if (quoted && input[index + 1] === "\"")
        index++;
      else
        quoted = !quoted;
    }
    else if (!quoted) {
      if (char === "\r" || char === "\n")
        break;
      if (counts.has(char))
        counts.set(char, counts.get(char)! + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

export interface CSVParseOptions {
  delimiter?: string;
  trim?: boolean;
  noheader?: boolean;
  headers?: string[];
}

/** Zero-dependency RFC-4180 compliant CSV parser replacing 151KB csvtojson runtime bundle overhead. */
export function parseCSVString(rawText: string, options: CSVParseOptions = {}): Record<string, string>[] {
  const input = rawText.replace(/^\uFEFF/, "");
  if (!input.trim())
    return [];
  const delimiter = options.delimiter || detectCSVDelimiter(input);
  const trim = options.trim ?? true;
  const noheader = options.noheader ?? true;

  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let fieldQuoted = false;
  let afterQuote = false;

  const pushField = () => {
    row.push(trim && !fieldQuoted ? field.trim() : (trim ? field.trim() : field));
    field = "";
    fieldQuoted = false;
    afterQuote = false;
  };
  const pushRow = () => {
    pushField();
    if (row.length > 1 || row[0] !== "")
      records.push(row);
    row = [];
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === "\"") {
        if (input[i + 1] === "\"") {
          field += "\"";
          i++;
        }
        else {
          inQuotes = false;
          afterQuote = true;
        }
      }
      else {
        field += ch;
      }
    }
    else if (ch === "\"" && !afterQuote && (trim ? !field.trim() : !field)) {
      field = "";
      inQuotes = true;
      fieldQuoted = true;
    }
    else if (ch === delimiter) {
      pushField();
    }
    else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && input[i + 1] === "\n")
        i++;
      pushRow();
    }
    else {
      afterQuote = false;
      field += ch;
    }
  }
  if (field !== "" || row.length > 0 || fieldQuoted)
    pushRow();

  if (!records.length)
    return [];

  let headers = options.headers;
  let dataStart = 0;
  if (!noheader) {
    headers = headers ?? records[0];
    dataStart = 1;
  }

  const out: Record<string, string>[] = [];
  for (let r = dataStart; r < records.length; r++) {
    const cols = records[r];
    const obj: Record<string, string> = {};
    const len = headers ? Math.max(headers.length, cols.length) : cols.length;
    for (let c = 0; c < len; c++) {
      const key = headers?.[c] ?? `field${c + 1}`;
      if (c < cols.length)
        obj[key] = cols[c];
    }
    out.push(obj);
  }
  return out;
}
