import { describe, expect, it } from "vitest";
import { appAdres } from "./adres";

describe("het adres van de installatie", () => {
  it("APP_URL gaat voor, zonder slash aan het eind", () => {
    expect(appAdres({ APP_URL: "https://kaart.bedrijf.nl/", RAILWAY_PUBLIC_DOMAIN: "x.up.railway.app" })).toBe("https://kaart.bedrijf.nl");
  });
  it("pakt anders het adres van Railway of Vercel", () => {
    expect(appAdres({ RAILWAY_PUBLIC_DOMAIN: "x.up.railway.app" })).toBe("https://x.up.railway.app");
    expect(appAdres({ VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" })).toBe("https://x.vercel.app");
  });
  it("een lege APP_URL telt niet", () => {
    expect(appAdres({ APP_URL: "", RAILWAY_PUBLIC_DOMAIN: "x.up.railway.app" })).toBe("https://x.up.railway.app");
  });
  it("lokaal: localhost", () => {
    expect(appAdres({})).toBe("http://localhost:3000");
  });
});
