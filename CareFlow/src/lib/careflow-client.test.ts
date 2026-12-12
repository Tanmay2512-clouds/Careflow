import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./careflow-client";

describe("api", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns successful JSON and sends same-origin JSON requests", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ clinics: [] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      api<{ clinics: unknown[] }>("/api/clinics", {
        method: "POST",
        body: JSON.stringify({ city: "Boston" }),
      }),
    ).resolves.toEqual({ clinics: [] });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/clinics",
      expect.objectContaining({
        credentials: "same-origin",
        headers: expect.objectContaining({
          "Content-Type": "application/json",
        }),
      }),
    );
  });

  it("surfaces API errors to the caller", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: "Please sign in." }), {
        status: 401,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(api("/api/me/queue")).rejects.toThrow("Please sign in.");
  });
});
