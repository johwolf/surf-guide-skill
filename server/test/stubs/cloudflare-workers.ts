// Minimal stand-in for the "cloudflare:workers" module under Node (vitest).
export class DurableObject {
  constructor(public ctx: unknown, public env: unknown) {}
}
