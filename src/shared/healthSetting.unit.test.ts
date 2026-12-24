import { describe, expect, it } from "vitest";
import { healthSetting } from "./healthSetting.js";

const privacyPage = "https://kk-forge.com/products/study-guide-maker/privacy";

describe("the app health setting", () => {
  it("links the app health section of the product's policy", () => {
    expect(healthSetting({ language: "en", privacyPage })).toEqual({
      label: "Send app health reports",
      text: "Anonymous reports on whether features work, so we can fix problems.",
      linkText: "Privacy policy",
      linkUrl: `${privacyPage}#app-health`,
    });
  });

  it.each([
    ["de", "Datenschutzerklärung"],
    ["de-AT", "Datenschutzerklärung"],
    ["pt-BR", "Política de privacidade"],
    ["nb", "Personvern"],
    ["en-GB", "Privacy policy"],
    ["xx", "Privacy policy"],
  ])("shows the texts of the browser language %s", (language, linkText) => {
    expect(healthSetting({ language, privacyPage }).linkText).toBe(linkText);
  });
});
