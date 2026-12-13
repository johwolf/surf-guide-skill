// Public pages, the OpenAI domain challenge and the widget domain.
import { describe, expect, it } from "vitest";
import worker, { buildServer } from "../src/index";
import { ORIGIN, WIDGET_URI } from "../src/config";

const get = (path: string, env = {}) => worker.fetch(new Request(`${ORIGIN}${path}`), env);

describe("public pages", () => {
  for (const [path, title] of [["/privacy", "Privacy policy"], ["/terms", "Terms of use"], ["/support", "Support"]]) {
    it(path, async () => {
      const res = await get(path);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toContain("text/html");
      expect(await res.text()).toContain(`<h1>${title}</h1>`);
    });
  }
  it("privacy policy names the data and the processors", async () => {
    const text = await (await get("/privacy")).text();
    for (const s of ["Open-Meteo", "Cloudflare", "1 hour", "7 days", "github.com/johwolf/surf-guide-skill/issues"]) {
      expect(text).toContain(s);
    }
  });
});

describe("OpenAI domain challenge", () => {
  it("is 404 until the token is set", async () => {
    expect((await get("/.well-known/openai-apps-challenge")).status).toBe(404);
  });
  it("returns only the token as plain text", async () => {
    const res = await get("/.well-known/openai-apps-challenge", { OPENAI_APPS_CHALLENGE: " abc123\n" });
    expect(res.headers.get("Content-Type")).toContain("text/plain");
    expect(await res.text()).toBe("abc123");
  });
});

describe("widget domain", () => {
  it("sets openai/widgetDomain to the server origin and leaves ui.domain unset", async () => {
    const server = buildServer(null) as unknown as { _registeredResources: Record<string, { readCallback: (u: URL, e: unknown) => Promise<{ contents: Array<{ _meta: Record<string, unknown> }> }> }> };
    const res = server._registeredResources[WIDGET_URI];
    const { contents } = await res.readCallback(new URL(WIDGET_URI), {});
    expect(contents[0]._meta["openai/widgetDomain"]).toBe(ORIGIN);
    expect((contents[0]._meta.ui as Record<string, unknown>).domain).toBeUndefined();
  });
});
