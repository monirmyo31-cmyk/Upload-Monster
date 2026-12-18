import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Store } from "../lib/store.mjs";

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const maProfile = () => JSON.parse(fs.readFileSync(path.join(root, "businesses", "ma-advanced-repair.json"), "utf8"));

export function tempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "answering-"));
  const log = console.log; console.log = () => {};
  const store = new Store(dir, path.join(root, "businesses"));
  console.log = log;
  return { store, dir };
}

/** A stand-in for the Anthropic client that plays back scripted replies. */
export function fakeClient(script) {
  const calls = [];
  let i = 0;
  return {
    calls,
    beta: { messages: { stream(params) {
      calls.push(structuredClone(params));
      const reply = script[i++];
      if (!reply) throw new Error("fake client ran out of replies");
      const handlers = [];
      let aborted = false;
      return {
        on(ev, fn) { if (ev === "text") handlers.push(fn); return this; },
        abort() { aborted = true; },
        get aborted() { return aborted; },
        async finalMessage() {
          const content = typeof reply === "function" ? reply(params) : reply;
          for (const b of content) if (b.type === "text") for (const h of handlers) h(b.text, b.text);
          return { content, stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn" };
        },
      };
    } } },
  };
}

export const text = (t) => ({ type: "text", text: t });
let n = 0;
export const use = (name, input) => ({ type: "tool_use", id: `tu_${++n}`, name, input });
