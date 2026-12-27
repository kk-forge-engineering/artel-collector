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
    ["pt", "Política de privacidade"],
    ["pt-AO", "Política de privacidade"],
    ["zh", "隐私权政策"],
    ["zh-CN", "隐私权政策"],
    ["zh-SG", "隐私权政策"],
    ["zh-Hans", "隐私权政策"],
    ["zh-Hans-HK", "隐私权政策"],
    ["zh-MO", "隱私權政策"],
    ["zh-Hant", "隱私權政策"],
    ["zh-Hant-TW", "隱私權政策"],
    ["zh-Hant-HK", "隱私權政策"],
    ["zh-Hant-MO", "隱私權政策"],
    ["zh-TW", "隱私權政策"],
    ["zh-HK", "隱私權政策"],
    ["nb", "Personvern"],
    ["en-GB", "Privacy policy"],
    ["xx", "Privacy policy"],
  ])("shows the texts of the browser language %s", (language, linkText) => {
    expect(healthSetting({ language, privacyPage }).linkText).toBe(linkText);
  });
});
