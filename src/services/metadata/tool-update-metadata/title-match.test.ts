// autocorrect-disable
import { describe, expect, it } from "vitest";
import { metadataIdentity, titlesAgree } from "./policy";
import { wouldFlattenTitle } from "./scientific-title";
import { hasScientificTitleConflict, normalizedTitle, sanitizeWebTitle } from "./title-match";

describe("title matching conflict guards", () => {
  it.each([
    ["Transport in 1T′-MoTe₂", "Transport in 1T-MoTe2"],
    ["Transport in 1T′ MoTe₂", "Transport in 1T MoTe2"],
    ["相变中的1T'-MoTe2薄膜", "相变中的2H-MoTe₂薄膜"],
    ["Redox of Fe²⁺", "Redox of Fe<sup>2−</sup>"],
    ["Binding of Co to the surface", "Binding of CO to the surface"],
    ["Layered MoSe2", "Layered MoS2"],
  ])("keeps scientific differences before normalization of %s", (title, other) => {
    expect(hasScientificTitleConflict(title, other)).toBe(true);
    expect(hasScientificTitleConflict(other, title)).toBe(true);
    expect(titlesAgree(title, other)).toBe(false);
    expect(metadataIdentity({ title }, { DOI: "10.1234/test" }, { title: other }, "identifier")).toBe(false);
  });

  it.each([
    ["1T′-MoTe₂", "1T'-MoTe2"],
    ["Layered ReS<sub>2</sub>", "Layered ReS₂"],
    ["Ion pairs of Fe²⁺", "Ion pairs of Fe<sup>2+</sup>"],
  ])("allows equivalent markup for %s", (left, right) => {
    expect(hasScientificTitleConflict(left, right)).toBe(false);
    expect(titlesAgree(left, right)).toBe(true);
  });

  it("retains local typesetting when the source only stripped markup", () => {
    expect(wouldFlattenTitle("Layered ReS<sub>2</sub>", "Layered ReS2")).toBe(true);
    expect(wouldFlattenTitle("Layered ReS<sub>2</sub>", "Layered ReS₂")).toBe(true);
    expect(wouldFlattenTitle("Layered ReS₂", "Layered ReS2")).toBe(true);
    expect(wouldFlattenTitle("Layered ReS2", "Layered ReS<sub>2</sub>")).toBe(false);
  });

  it("rejects Chinese titles with conflicting material, layer, or model tokens", () => {
    expect(titlesAgree("单层ReS2的铁电性研究", "单层MoS2的铁电性研究")).toBe(false);
    expect(titlesAgree("1L MoS2的光学性质研究", "2L MoS2的光学性质研究")).toBe(false);
    expect(titlesAgree("基于GPT-4的医学问答系统研究", "基于GPT-3的医学问答系统研究")).toBe(false);
    expect(titlesAgree("基于MoS2的铁电性研究", "基于ReS2的铁电性研究：理论与实验")).toBe(false);
  });

  it("rejects English long titles with material, layer, or version conflicts", () => {
    expect(
      titlesAgree(
        "Ultrafast carrier dynamics in monolayer ReS2 crystals under high pressure",
        "Ultrafast carrier dynamics in monolayer MoS2 crystals under high pressure",
      ),
    ).toBe(false);
    expect(
      titlesAgree(
        "Optical and electronic properties of 1L MoS2 on SiO2 substrates",
        "Optical and electronic properties of 2L MoS2 on SiO2 substrates",
      ),
    ).toBe(false);
    expect(
      titlesAgree(
        "Evaluating clinical reasoning capabilities of GPT-4 on medical licensing exams",
        "Evaluating clinical reasoning capabilities of GPT-3 on medical licensing exams",
      ),
    ).toBe(false);
    expect(
      titlesAgree(
        "Synthesis and characterization of ZnO nanoparticles for photocatalysis applications",
        "Synthesis and characterization of CuO nanoparticles for photocatalysis applications",
      ),
    ).toBe(false);
    expect(
      titlesAgree(
        "First principles study of graphene nanoribbons for nanoelectronic device applications",
        "First principles study of silicene nanoribbons for nanoelectronic device applications",
      ),
    ).toBe(false);
  });

  it("preserves Unicode subscript ReS₂ vs ReS2 and HTML subscripts", () => {
    expect(titlesAgree("Ferroelectricity in ReS₂", "Ferroelectricity in ReS2")).toBe(true);
    expect(titlesAgree("单层ReS₂的铁电性研究", "单层ReS2的铁电性研究")).toBe(true);
    expect(titlesAgree("Spin dynamics in ReS<sub>2</sub>", "Spin dynamics in ReS₂")).toBe(true);
    expect(normalizedTitle("ReS₂")).toBe("res2");
  });

  it("preserves subtitle matches while rejecting conflicting subtitles", () => {
    expect(titlesAgree("Ferroelectricity in ReS2", "Ferroelectricity in ReS2: A First-Principles Study")).toBe(true);
    expect(titlesAgree("Ferroelectricity in ReS₂", "Ferroelectricity in ReS2: Implications for 2D Devices")).toBe(true);
    expect(titlesAgree("基于ReS2的场效应晶体管研究", "基于ReS2的场效应晶体管研究：一种新方法")).toBe(true);
    expect(titlesAgree("基于深度学习的图像去噪算法研究", "基于深度学习的图像去噪算法研究——以2D医学图像为例")).toBe(true);
    expect(titlesAgree("Quantum Computing in Practice: Principles and Methods", "Quantum Computing in Practice: Applications and Theory")).toBe(false);
  });

  it("allows benign fuzzy variations without material or numeric conflicts", () => {
    expect(
      titlesAgree(
        "Quantum transport in two-dimensional materials under high magnetic fields",
        "Quantum transport in two-dimensional materials under high magnetic field",
      ),
    ).toBe(true);
    expect(
      titlesAgree(
        "A novel method for image segmentation using deep neural networks",
        "Novel method for image segmentation using deep neural networks",
      ),
    ).toBe(true);
    expect(
      titlesAgree(
        "Synthesis and characterisation of graphene oxide membranes for water purification",
        "Synthesis and characterization of graphene oxide membranes for water purification",
      ),
    ).toBe(true);
    expect(sanitizeWebTitle("Graphene Oxide Membranes - ScienceDirect")).toBe("Graphene Oxide Membranes");
  });

  it("matches glued PDF-extracted titles against properly spaced titles", () => {
    expect(
      titlesAgree(
        "Domain-wall-MediatedUltralow-barrier sliding andPinning in ferroelectric moiré superlattices revealed by MachineLearning",
        "Domain-wall-mediated ultralow-barrier sliding and pinning in ferroelectric moiré superlattices revealed by machine learning",
      ),
    ).toBe(true);
  });
});
