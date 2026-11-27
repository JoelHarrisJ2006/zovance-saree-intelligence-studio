
const PART_LABELS = {
  body: "Saree Body",
  border: "Border",
  pallu: "Pallu",
  motifs: "Motifs",
};

function getColorName(r, g, b) {
  if (r > 150 && g > 110 && b < 100 && r > b * 1.5) {
    return "Golden / Yellow";
  }

  if (r > 130 && g > 90 && b > 90 && Math.abs(r - g) < 45) {
    return "Warm Beige / Brown";
  }

  if (r > g * 1.5 && r > b * 1.3) {
    if (r < 90) return "Dark Red";
    if (r < 150) return "Deep Red";
    return "Red";
  }

  if (r > b * 1.3 && g > b * 1.2) {
    return "Orange / Warm Tone";
  }

  if (b > r * 1.2 && b > g * 1.1) {
    return "Blue";
  }

  if (r < 90 && g < 90 && b < 90) {
    return "Black / Dark";
  }

  if (r > 190 && g > 190 && b > 190) {
    return "White / Light";
  }

  if (r > g * 1.1 && b > g * 1.1) {
    return "Purple / Magenta";
  }

  if (g > r * 1.15 && g > b * 1.15) {
    return "Green";
  }

  if (Math.max(r, g, b) - Math.min(r, g, b) < 25) {
    return "Neutral / Grey";
  }

  return "Mixed Colour";
}

export async function analyzeSareeImage(file, part) {
  const image = new Image();
  const url = URL.createObjectURL(file);

  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = url;
    });

    const canvas = document.createElement("canvas");
    const maxDimension = 300;

    const scale = Math.min(
      1,
      maxDimension / Math.max(image.naturalWidth, image.naturalHeight)
    );

    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));

    const ctx = canvas.getContext("2d", {
      willReadFrequently: true,
    });

    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

    const pixels = ctx.getImageData(
      0,
      0,
      canvas.width,
      canvas.height
    ).data;

    const colorBuckets = {};
    let brightnessSum = 0;
    let goldPixels = 0;
    let redPixels = 0;
    let darkPixels = 0;
    let colorfulPixels = 0;
    let totalPixels = 0;

    const gray = [];

    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];

      const brightness = (r + g + b) / 3;

      brightnessSum += brightness;
      totalPixels++;

      gray.push(
        0.299 * r +
        0.587 * g +
        0.114 * b
      );

      const colorName = getColorName(r, g, b);

      colorBuckets[colorName] =
        (colorBuckets[colorName] || 0) + 1;

      if (
        r > 120 &&
        g > 75 &&
        b < 110 &&
        r > b * 1.5 &&
        g > b * 1.2
      ) {
        goldPixels++;
      }

      if (r > g * 1.35 && r > b * 1.2) {
        redPixels++;
      }

      if (brightness < 60) {
        darkPixels++;
      }

      if (Math.max(r, g, b) - Math.min(r, g, b) > 35) {
        colorfulPixels++;
      }
    }

    const sortedColors = Object.entries(colorBuckets)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([name, count]) => ({
        name,
        percentage: Math.round((count / totalPixels) * 100),
      }));

    let textureScore = 0;
    let textureCount = 0;

    const width = canvas.width;

    for (let y = 0; y < canvas.height - 1; y++) {
      for (let x = 0; x < canvas.width - 1; x++) {
        const index = y * width + x;

        const difference =
          Math.abs(gray[index] - gray[index + 1]) +
          Math.abs(gray[index] - gray[index + width]);

        textureScore += difference;
        textureCount++;
      }
    }

    const averageTexture = textureCount
      ? textureScore / textureCount
      : 0;

    const averageBrightness = Math.round(
      brightnessSum / totalPixels
    );

    const goldPercentage = Math.round(
      (goldPixels / totalPixels) * 100
    );

    const darkPercentage = Math.round(
      (darkPixels / totalPixels) * 100
    );

    const colorfulPercentage = Math.round(
      (colorfulPixels / totalPixels) * 100
    );

    const textureLevel =
      averageTexture > 30
        ? "High visible detail"
        : averageTexture > 15
        ? "Moderate visible detail"
        : "Low visible detail";

    let observations = [];

    if (part === "body") {
      observations = [
        `Dominant fabric colour: ${sortedColors[0]?.name || "Unknown"}`,
        `Colour distribution: ${sortedColors.map((c) => `${c.name} (${c.percentage}%)`).join(", ")}`,
        `Visible texture: ${textureLevel}`,
        `Dark pixels: approximately ${darkPercentage}%`,
      ];
    }

    if (part === "border") {
      observations = [
        `Dominant border colour: ${sortedColors[0]?.name || "Unknown"}`,
        `Gold-like colour pixels: approximately ${goldPercentage}%`,
        `Colour variation: ${colorfulPercentage}% of pixels`,
        `Visible detail: ${textureLevel}`,
      ];
    }

    if (part === "pallu") {
      observations = [
        `Dominant colours: ${sortedColors.map((c) => c.name).join(", ")}`,
        `Gold-like colour pixels: approximately ${goldPercentage}%`,
        `Visible detail: ${textureLevel}`,
        `Colour variation: ${colorfulPercentage}% of pixels`,
      ];
    }

    if (part === "motifs") {
      observations = [
        `Detected dominant colours: ${sortedColors.map((c) => c.name).join(", ")}`,
        `Gold-like colour pixels: approximately ${goldPercentage}%`,
        `Colour variation: ${colorfulPercentage}%`,
        `Texture/detail estimate: ${textureLevel}`,
      ];
    }

    return {
      part,
      partName: PART_LABELS[part],
      width: image.naturalWidth,
      height: image.naturalHeight,
      dominantColors: sortedColors,
      brightness: averageBrightness,
      goldPercentage,
      darkPercentage,
      colorfulPercentage,
      textureScore: Math.round(averageTexture * 100) / 100,
      textureLevel,
      observations,
      engine: "Local Computer Vision",
      note: "These are pixel-based observations, not semantic AI interpretation.",
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
