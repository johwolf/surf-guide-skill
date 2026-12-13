// Shared constants. Kept out of index.ts: the Workers runtime treats every
// named export of the entry module as an entrypoint and rejects non-functions.

export const ORIGIN = "https://surf-guide-mcp.surf-guide-mcp.workers.dev";
// Bump the version in the URI whenever the widget changes: hosts cache by URI.
export const WIDGET_URI = "ui://surf-guide/forecast-v1.html";
