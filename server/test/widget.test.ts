// The MCP Apps view: wiring on the server and rendering in a DOM.
// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { report, type Spot } from "../src/analysis";
import { buildServer } from "../src/index";
import { WIDGET_URI } from "../src/config";
import { render, setData } from "../widget/main";

const fixture = (f: string) => {
  const c = JSON.parse(readFileSync(join(__dirname, "..", "..", "tests", "fixtures", f), "utf8"));
  return report(c.spots as Spot[], c.marine, c.weather, c.hours, "2026-12-13T08:00Z");
};

async function rpc(method: string, params: unknown = {}) {
  const { WebStandardStreamableHTTPServerTransport } = await import("@modelcontextprotocol/server");
  const server = buildServer(null);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  const res = await transport.handleRequest(new Request("http://x/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-11-25" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  }));
  return (await res.json()).result;
}

describe("server wiring", () => {
  it("links the tool to the view", async () => {
    const { tools } = await rpc("tools/list");
    const tool = tools.find((t: { name: string }) => t.name === "get_surf_forecast");
    expect(tool._meta.ui.resourceUri).toBe(WIDGET_URI);
    expect(tool._meta["openai/outputTemplate"]).toBe(WIDGET_URI);
    expect(tool.annotations.readOnlyHint).toBe(true);
    // without the skill (connector only) the model must still ask for the level
    expect(tool.description).toMatch(/ask for it first if unknown/);
  });
  it("tells the model to ask for the surfer's level", async () => {
    const r = await rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } });
    expect(r.instructions.length).toBeLessThanOrEqual(512); // ChatGPT reads the first 512 chars
    expect(r.instructions).toMatch(/know the surfer's level; if the conversation does not say, ask/);
  });
  it("serves the view as a self-contained MCP App", async () => {
    const { contents } = await rpc("resources/read", { uri: WIDGET_URI });
    expect(contents[0].mimeType).toBe("text/html;profile=mcp-app");
    expect(contents[0].text).toMatch(/^<!doctype html>/);
    expect(contents[0].text).not.toMatch(/<script[^>]+src=/); // no external scripts
    expect(contents[0]._meta.ui.csp).toEqual({ connectDomains: [], resourceDomains: [] });
  });
});

describe("view", () => {
  it("shows a waiting message before data arrives", () => {
    const root = document.createElement("div");
    render(root);
    expect(root.textContent).toContain("Waiting");
  });
  it("renders a spot x day grid and details", () => {
    const data = fixture("biscay-canaries-3d.json");
    setData(data);
    const root = document.createElement("div");
    render(root);
    expect(root.querySelectorAll(".rowhead")).toHaveLength(2);
    // the spots sit in different time zones, so their dates differ: union of days
    const dates = new Set(data.spots.flatMap((s) => s.days.map((d) => d.date)));
    expect(dates.size).toBe(4);
    expect(root.querySelectorAll(".colhead")).toHaveLength(4);
    expect(root.querySelectorAll("button.cell")).toHaveLength(8);
    expect(root.querySelectorAll("button.cell.none")).toHaveLength(2);
    const first = data.spots[0].days[0];
    expect(root.querySelector(".cell.sel .wave")!.textContent).toBe(`${first.waves_max_m} m`);
    expect(root.querySelector(".detail h2")!.textContent).toContain("Hossegor");
    expect(root.querySelectorAll(".tides li").length).toBe(first.tides.length);
    // selecting another cell updates the details
    (root.querySelectorAll("button.cell")[5] as HTMLButtonElement).click();
    expect(root.querySelector(".detail h2")!.textContent).toContain("El Cotillo");
  });
  it("shows spots without data", () => {
    setData(fixture("synthetic-inland.json"));
    const root = document.createElement("div");
    render(root);
    expect(root.querySelector(".detail")!.textContent).toContain("inland");
  });
});
