import { expect, it } from "vitest"
import { parseProfileCode, profileLink } from "./protocol"
it("accepts only a confirmed public profile ID or portable profile QR without credentials", () => {
  const id = "SXL-012345ABCDEF",
    origin = "https://split-xl.example"
  expect(parseProfileCode(id, origin)).toBe(id)
  expect(parseProfileCode(profileLink(id, origin), origin)).toBe(id)
  expect(parseProfileCode(profileLink(id, "https://another-preview.vercel.app"), origin)).toBe(id)
  expect(parseProfileCode(profileLink(id, "https://split-xl.vercel.app"), origin)).toBe(id)
  for (const value of [
    "https://evil.example/not-a-profile/" + id,
    "https://user:password@example.test/connect/" + id,
    "javascript://example.test/connect/" + id,
    profileLink(id, origin) + "?token=secret",
    profileLink(id, origin) + "#secret",
    "javascript:alert(1)",
    "user@example.test"
  ])
    expect(() => parseProfileCode(value, origin)).toThrow("profile QR")
})
