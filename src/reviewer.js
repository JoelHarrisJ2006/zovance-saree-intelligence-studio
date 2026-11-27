
const REQUIRED_PARTS = ["body", "border", "pallu", "motifs"];

const PART_NAMES = {
  body: "Saree Body",
  border: "Border",
  pallu: "Pallu",
  motifs: "Motifs",
};

export function reviewSaree(uploads, validations, analyses, humanReviews) {
  const findings = [];
  const missing = [];
  const approvedParts = [];

  for (const part of REQUIRED_PARTS) {
    const validation = validations?.[part];
    const analysis = analyses?.[part];
    const upload = uploads?.[part];

    if (!upload) {
      missing.push(`${PART_NAMES[part]} image is missing.`);
      continue;
    }

    if (!validation) {
      missing.push(`${PART_NAMES[part]} has not been validated.`);
      continue;
    }

    if (!validation.passed) {
      findings.push({
        severity: "critical",
        part,
        message: `${PART_NAMES[part]} failed image validation.`,
      });
      continue;
    }

    if (!analysis) {
      missing.push(`${PART_NAMES[part]} analysis is incomplete.`);
      continue;
    }

    if (!humanReviews?.[part]) {
      findings.push({
        severity: "review",
        part,
        message: `${PART_NAMES[part]} requires human confirmation.`,
      });
    } else {
      approvedParts.push(part);
    }

    if (!analysis.dominantColors?.length) {
      findings.push({
        severity: "warning",
        part,
        message: `No dominant colours detected for ${PART_NAMES[part]}.`,
      });
    }

    if (analysis.brightness < 30) {
      findings.push({
        severity: "warning",
        part,
        message: `${PART_NAMES[part]} image is very dark.`,
      });
    }

    if (analysis.colorfulPercentage < 5) {
      findings.push({
        severity: "warning",
        part,
        message: `${PART_NAMES[part]} has limited measured colour variation.`,
      });
    }
  }

  const criticalCount = findings.filter(
    item => item.severity === "critical"
  ).length;

  const reviewCount = findings.filter(
    item => item.severity === "review"
  ).length;

  const warningCount = findings.filter(
    item => item.severity === "warning"
  ).length;

  const complete =
    missing.length === 0 &&
    criticalCount === 0 &&
    reviewCount === 0 &&
    approvedParts.length === 4;

  const specification = {};

  for (const part of REQUIRED_PARTS) {
    const analysis = analyses?.[part];

    if (!analysis) continue;

    specification[part] = {
      component: PART_NAMES[part],
      dominantColors: analysis.dominantColors || [],
      brightness: analysis.brightness,
      textureScore: analysis.textureScore,
      textureDescription: analysis.textureLevel,
      goldLikeColorPercentage: analysis.goldPercentage,
      colorfulPixelPercentage: analysis.colorfulPercentage,
      referenceResolution: `${analysis.width} × ${analysis.height}`,
      validationScore: validations?.[part]?.score ?? null,
      humanConfirmed: Boolean(humanReviews?.[part]),
      source: "Local pixel analysis",
    };
  }

  return {
    status: complete ? "APPROVED" : "NEEDS_REVIEW",
    complete,
    timestamp: new Date().toISOString(),

    summary: {
      referencesProvided: REQUIRED_PARTS.filter(
        part => Boolean(uploads?.[part])
      ).length,

      referencesValidated: REQUIRED_PARTS.filter(
        part => Boolean(validations?.[part]?.passed)
      ).length,

      reportsGenerated: REQUIRED_PARTS.filter(
        part => Boolean(analyses?.[part])
      ).length,

      humanConfirmed: approvedParts.length,
      warnings: warningCount,
      reviewItems: reviewCount,
      criticalIssues: criticalCount,
    },

    missing,
    findings,
    specification,

    limitations: [
      "Local computer vision measures image pixels and colour statistics.",
      "It cannot reliably identify saree weave, motif identity, border geometry, or garment construction.",
      "Gold-like colour detection does not prove real zari or metallic thread.",
      "Human confirmation is required for design interpretation.",
      "No AI image generation has been performed at this stage.",
    ],
  };
}
