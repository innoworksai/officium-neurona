import { z } from "zod";
import { EngineError } from "@/lib/context-engine/notes";
import { PathError } from "@/lib/context-engine/paths";
import { interviewPrompt, navigationHint, TOOLS, TOOLS_BY_NAME, type ToolRuntime } from "./tools";

// Minimal stateless JSON-RPC 2.0 dispatch for MCP over Streamable HTTP.
// No sessions, no SSE resumability — a new "server" per request (bouwplan
// §4). Shaped to drop onto the official SDK / the 2026-07-28 sessionless spec.

const SERVER_INFO = { name: "officium-neurona", version: "0.1.0" };
const DEFAULT_PROTOCOL = "2025-06-18";

type RpcRequest = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: unknown };
type RpcResponse = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string; data?: unknown } };

const ok = (id: RpcRequest["id"], result: unknown): RpcResponse => ({ jsonrpc: "2.0", id: id ?? null, result });
const err = (id: RpcRequest["id"], code: number, message: string, data?: unknown): RpcResponse => ({
  jsonrpc: "2.0",
  id: id ?? null,
  error: { code, message, data },
});

function toolDescriptors() {
  return TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: jsonSchema(t.schema),
    annotations: t.annotations,
  }));
}

function jsonSchema(schema: z.ZodTypeAny) {
  const js = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
  delete js.$schema;
  return js;
}

export async function handleRpc(msg: RpcRequest, rt: ToolRuntime): Promise<RpcResponse | null> {
  // Notifications (no id) get no response.
  const isNotification = msg.id === undefined || msg.id === null;

  switch (msg.method) {
    case "initialize": {
      const requested = (msg.params as { protocolVersion?: string })?.protocolVersion;
      return ok(msg.id, {
        protocolVersion: requested ?? DEFAULT_PROTOCOL,
        capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: await navigationHint(rt).catch(() => "Officium Neurona: de kaart van dit bedrijf."),
      });
    }
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;
    case "ping":
      return ok(msg.id, {});
    case "prompts/list":
      return ok(msg.id, {
        prompts: [{ name: "interview", title: "Bedrijf in kaart brengen", description: "Breng het bedrijf in een uur in kaart: koers, afdelingen, mensen, processen en systemen." }],
      });
    case "prompts/get": {
      const name = (msg.params as { name?: string })?.name;
      if (name !== "interview") return err(msg.id, -32602, `Unknown prompt: ${name}`);
      return ok(msg.id, {
        description: "Bedrijf in kaart brengen",
        messages: [{ role: "user", content: { type: "text", text: await interviewPrompt(rt) } }],
      });
    }
    case "tools/list":
      return ok(msg.id, { tools: toolDescriptors() });
    case "tools/call": {
      const params = msg.params as { name?: string; arguments?: unknown };
      const tool = params?.name ? TOOLS_BY_NAME.get(params.name) : undefined;
      if (!tool) return err(msg.id, -32602, `Unknown tool: ${params?.name}`);
      const parsed = tool.schema.safeParse(params.arguments ?? {});
      if (!parsed.success) return err(msg.id, -32602, "Invalid arguments", z.treeifyError(parsed.error));
      try {
        const r = await tool.handler(parsed.data, rt);
        return ok(msg.id, {
          content: [{ type: "text", text: r.text }],
          ...(r.structured !== undefined ? { structuredContent: r.structured } : {}),
          isError: r.isError ?? false,
        });
      } catch (e) {
        // Engine/validation errors come back as tool errors (the model can react);
        // unexpected errors as a generic tool error too — never leak internals.
        const message =
          e instanceof EngineError || e instanceof PathError
            ? e.message
            : "Internal error executing tool.";
        if (!(e instanceof EngineError) && !(e instanceof PathError)) console.error("[mcp] tool error", e);
        return ok(msg.id, { content: [{ type: "text", text: message }], isError: true });
      }
    }
    default:
      return isNotification ? null : err(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

export async function handleMessages(
  body: unknown,
  rt: ToolRuntime,
): Promise<RpcResponse | RpcResponse[] | null> {
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handleRpc(m as RpcRequest, rt)))).filter(
      (r): r is RpcResponse => r !== null,
    );
    return out.length ? out : null;
  }
  return handleRpc(body as RpcRequest, rt);
}
