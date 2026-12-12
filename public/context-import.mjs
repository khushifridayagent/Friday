// Text-only parser for the common mapping/current_node shape of a ChatGPT JSON export.
// Runs locally in the browser. No file is transmitted by this module.
export const EXPORT_BYTES = 12 * 1024 * 1024;
const RECORDS = 5000, NODES = 24000, CHARS = 12000;
const own = (obj,key) => Object.hasOwn(obj,key);
const object = x => x && typeof x === "object" && !Array.isArray(x);
const clean = x => typeof x === "string" ? x.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,"").trim() : "";
export function parseChatGPTExport(raw) {
  if (typeof raw !== "string" || raw.length > EXPORT_BYTES || new TextEncoder().encode(raw).length > EXPORT_BYTES) throw new Error("Choose a JSON file up to 12 MiB.");
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw new Error("This file is not valid JSON."); }
  if (object(parsed) && parsed.version === 1 && Array.isArray(parsed.projects)) {
    if (parsed.projects.length > RECORDS) throw new Error("Too many Friday snapshots.");
    const entries = [];
    let skipped = 0;
    for (const item of parsed.projects) {
      const title = clean(item?.title), text = clean(item?.text);
      if (!object(item) || !title || !text || /[\uD800-\uDFFF]/u.test(title+text)) { skipped++; continue; }
      entries.push({title:title.slice(0,120).replace(/[\uD800-\uDBFF]$/u,""),text:text.slice(0,CHARS).replace(/[\uD800-\uDBFF]$/u,""),truncated:title.length>120||text.length>CHARS});
    }
    return {entries,skipped};
  }
  const input = Array.isArray(parsed) ? parsed : object(parsed) && Array.isArray(parsed.conversations) ? parsed.conversations : null;
  if (!input || input.length > RECORDS) throw new Error("Expected a ChatGPT conversation list with at most 5,000 entries.");
  let skipped = 0;
  const entries = [];
  for (const row of input) {
    if (!object(row?.mapping) || typeof row.current_node !== "string" || !row.current_node || Object.keys(row.mapping).length > NODES) { skipped++; continue; }
    const seen = new Set(); let node = row.current_node, valid = true, length = 0, truncated = false;
    const out = [];
    while (node !== null) {
      if (typeof node !== "string" || seen.has(node) || seen.size >= NODES || !own(row.mapping,node) || !object(row.mapping[node])) { valid = false; break; }
      seen.add(node);
      const entry = row.mapping[node], message = entry.message, role = message?.author?.role;
      if ((role === "user" || role === "assistant") && message?.content?.content_type === "text" && Array.isArray(message.content.parts) && !message?.metadata?.is_visually_hidden_from_conversation && (message.channel == null || message.channel === "final") && (message.recipient == null || message.recipient === "all") && !message?.metadata?.is_hidden && !message?.metadata?.is_redacted && !message?.metadata?.is_visually_hidden) {
        const excerpt = message.content.parts.filter(p=>typeof p==="string").map(p=>clean(p).slice(0,CHARS+1)).join("\n");
        if (excerpt) {
          const prefix = role === "user" ? "User: " : "Assistant: ";
          // If budget is exceeded retain most recent text, and continue validating the graph.
          if (length >= CHARS) { truncated = true; } else {
            const text = prefix + excerpt;
            const room = CHARS - length;
            out.push(text.slice(0,room).replace(/[\uD800-\uDBFF]$/u,""));
            if (text.length > room) truncated = true;
            length += text.length + 2;
          }
        }
      }
      node = entry.parent ?? null;
    }
    if (!valid || !out.length) { skipped++; continue; }
    entries.push({title:clean(row.title).slice(0,120) || "Untitled conversation",text:out.reverse().join("\n\n"),truncated});
  }
  return {entries,skipped};
}
