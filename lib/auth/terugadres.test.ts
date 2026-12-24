import { describe, expect, it } from "vitest";
import { veiligTerugadres } from "./terugadres";

describe("terug naar het AI-programma", () => {
  it.each(["https://claude.ai/api/mcp/auth_callback", "https://chatgpt.com/connector_platform_oauth_redirect", "http://localhost:33418/callback", "http://127.0.0.1:8080/", "cursor://anysphere.cursor-retrieval/oauth"])("mag: %s", (a) => {
    expect(veiligTerugadres(a)).toBe(true);
  });
  it.each(["javascript:alert(1)", "javascript://claude.ai/%0aalert(1)", " JavaScript://x/%0aalert(1)", "java\nscript:alert(1)", "data:text/html,<script>1</script>", "vbscript:x", "file:///etc/passwd", "http://claude.ai/x", "https://a:b@claude.ai/", "mailto:x@y.nl", "onzin", ""])("mag niet: %s", (a) => {
    expect(veiligTerugadres(a)).toBe(false);
  });
});
