import { describe, expect, it } from "vitest";
import {
  normalizeCreatorLastName,
  normalizeCreatorSpacingAndInitials,
  normalizePlaceName,
  normalizePublisherName,
  normalizeWhitespace,
  splitMultiValueField,
  stripDiacritics,
} from "./entity-normalizer";

describe("stripDiacritics", () => {
  it("strips combining marks and special Latin letters", () => {
    expect(stripDiacritics("Martínez")).toBe("Martinez");
    expect(stripDiacritics("Müller")).toBe("Muller");
    expect(stripDiacritics("Łódź")).toBe("Lodz");
    expect(stripDiacritics("Søren Kierkegaard")).toBe("Soren Kierkegaard");
    expect(stripDiacritics("Æthelred")).toBe("AEthelred");
    expect(stripDiacritics("Cœur")).toBe("Coeur");
    expect(stripDiacritics("Groß")).toBe("Gross");
  });
});

describe("normalizeWhitespace", () => {
  it("collapses NBSP and repeated whitespace", () => {
    expect(normalizeWhitespace("  John\u00A0\u00A0  Doe  ")).toBe("John Doe");
  });
});

describe("splitMultiValueField", () => {
  it("splits semicolon and slash-delimited values cleanly", () => {
    expect(splitMultiValueField("New York ; London / Berlin")).toEqual(["New York", "London", "Berlin"]);
    expect(splitMultiValueField("Taylor & Francis")).toEqual(["Taylor & Francis"]);
  });
});

describe("normalizeCreatorSpacingAndInitials", () => {
  it("normalizes adjacent Latin initials and spacing", () => {
    expect(normalizeCreatorSpacingAndInitials("J.K.")).toBe("J. K.");
    expect(normalizeCreatorSpacingAndInitials("A.B.C.")).toBe("A. B. C.");
    expect(normalizeCreatorSpacingAndInitials("J K")).toBe("J. K.");
    expect(normalizeCreatorSpacingAndInitials("J.  K.")).toBe("J. K.");
    expect(normalizeCreatorSpacingAndInitials("J.-P.")).toBe("J.-P.");
  });

  it("preserves full names and CJK names", () => {
    expect(normalizeCreatorSpacingAndInitials("John Alan")).toBe("John Alan");
    expect(normalizeCreatorSpacingAndInitials("Jean-Luc")).toBe("Jean-Luc");
    expect(normalizeCreatorSpacingAndInitials("三  ")).toBe("三");
  });

  it("strips stray commas from creator names", () => {
    expect(normalizeCreatorSpacingAndInitials(", John,")).toBe("John");
    expect(normalizeCreatorLastName("  Smith,  ")).toBe("Smith");
  });
});

describe("normalizePublisherName", () => {
  it("normalizes corporate suffixes, abbreviations, and known academic publishers", () => {
    expect(normalizePublisherName("Springer-Verlag")).toBe("Springer");
    expect(normalizePublisherName("Springer Science+Business Media")).toBe("Springer");
    expect(normalizePublisherName("Elsevier B.V.")).toBe("Elsevier");
    expect(normalizePublisherName("Elsevier Science Ltd.")).toBe("Elsevier");
    expect(normalizePublisherName("Oxford Univ. Press")).toBe("Oxford University Press");
    expect(normalizePublisherName("Cambridge Univ. Pr.")).toBe("Cambridge University Press");
    expect(normalizePublisherName("Taylor & Francis Group")).toBe("Taylor & Francis");
    expect(normalizePublisherName("MIT Press, Inc.")).toBe("MIT Press");
  });

  it("handles multi-value publishers and deduplicates", () => {
    expect(normalizePublisherName("Springer-Verlag ; Springer")).toBe("Springer");
    expect(normalizePublisherName("MIT Press / Academic Press, LLC")).toBe("MIT Press; Academic Press");
  });
});

describe("normalizePlaceName", () => {
  it("folds US states to 2-letter postal codes and strips redundant USA", () => {
    expect(normalizePlaceName("Cambridge, Mass.")).toBe("Cambridge, MA");
    expect(normalizePlaceName("Cambridge, Massachusetts, USA")).toBe("Cambridge, MA");
    expect(normalizePlaceName("Berkeley, Calif., U.S.A.")).toBe("Berkeley, CA");
    expect(normalizePlaceName("New York, N.Y., United States")).toBe("New York, NY");
    expect(normalizePlaceName("Princeton, N.J.")).toBe("Princeton, NJ");
    expect(normalizePlaceName("Washington, D.C.")).toBe("Washington, DC");
    expect(normalizePlaceName("Washington D.C., USA")).toBe("Washington, DC");
  });

  it("normalizes UK/USA country suffixes and multi-value places", () => {
    expect(normalizePlaceName("London, United Kingdom")).toBe("London, UK");
    expect(normalizePlaceName("New York, NY ; London, U.K.")).toBe("New York, NY; London, UK");
    expect(normalizePlaceName("Berlin ; Berlin")).toBe("Berlin");
  });
});
