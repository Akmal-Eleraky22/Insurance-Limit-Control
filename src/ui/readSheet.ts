/**
 * Reads an Excel (.xlsx) or CSV file into its sheets of rows, in the browser, without a library.
 * An .xlsx file is a zip of XML files: the browser unpacks and parses both itself.
 */
export async function readSheets(file: Blob & { name: string }): Promise<string[][][]> {
  if (/\.csv$/i.test(file.name)) return [csvRows(await file.text())];
  const bytes = new Uint8Array(await file.arrayBuffer()), view = new DataView(bytes.buffer);
  const wrong = () => new Error("This file could not be read. Save it as an Excel workbook (.xlsx) or CSV.");
  // The zip's list of files is found from its end record.
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw wrong();
  const entries = new Map<string, { at: number; size: number; method: number }>();
  for (let i = 0, p = view.getUint32(end + 16, true); i < view.getUint16(end + 10, true); i++) {
    const nameLength = view.getUint16(p + 28, true), local = view.getUint32(p + 42, true);
    entries.set(new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLength)), {
      at: local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true), size: view.getUint32(p + 20, true), method: view.getUint16(p + 10, true),
    });
    p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  const xml = async (name: string): Promise<Document | null> => {
    const e = entries.get(name);
    if (!e) return null;
    const packed = bytes.slice(e.at, e.at + e.size);
    const text = e.method === 0 ? new TextDecoder().decode(packed) : await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    return new DOMParser().parseFromString(text, "application/xml");
  };
  const all = (node: Document | Element, tag: string) => Array.from(node.getElementsByTagNameNS("*", tag));
  const textOf = (node: Element) => all(node, "t").map((t) => t.textContent || "").join("");
  const strings = await xml("xl/sharedStrings.xml");
  const shared = strings ? all(strings, "si").map(textOf) : [];
  const names = [...entries.keys()].filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!names.length) throw wrong();
  const sheets: string[][][] = [];
  for (const name of names) {
    const doc = (await xml(name))!;
    sheets.push(all(doc, "row").map((row) => {
      const out: string[] = [];
      all(row, "c").forEach((c, i) => {
        const letters = (c.getAttribute("r") || "").replace(/\d+/g, "");
        const col = letters ? [...letters].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 : i;
        const type = c.getAttribute("t"), v = all(c, "v")[0]?.textContent ?? "";
        out[col] = (type === "s" ? shared[Number(v)] ?? "" : type === "inlineStr" ? textOf(c) : v).trim();
      });
      return Array.from(out, (x) => x ?? "");
    }).filter((r) => r.some(Boolean)));
  }
  return sheets;
}

/** Comma separated, with "quoted" fields. */
function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i <= s.length; i++) {
    const ch = s[i];
    if (quoted && ch !== undefined) {
      if (ch !== '"') field += ch;
      else if (s[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === "," || ch === "\n" || ch === undefined) {
      row.push(field.trim()); field = "";
      if (ch !== ",") { if (row.some(Boolean)) rows.push(row); row = []; }
    } else field += ch;
  }
  return rows;
}
