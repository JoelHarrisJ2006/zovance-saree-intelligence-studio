import { useState } from "react";
import { analyzeSareeImage } from "./analysis";
import { reviewSaree } from "./reviewer";

// FIXED: Use the deployed backend instead of localhost
const API_BASE_URL =
  "https://zovance-saree-intelligence-studio.onrender.com";

const standardPhotoshootPrompt = `Create a premium, photorealistic e-commerce fashion photoshoot of an Indian woman wearing the saree represented by the FOUR uploaded reference images.

REFERENCE ROLES:
1. BODY image: faithfully match the main saree fabric colour, weave, texture and pattern.
2. BORDER image: faithfully match border design, colour, width, placement and embellishments.
3. PALLU image: faithfully match the pallu pattern, layout, colours and decorative details.
4. MOTIFS image: faithfully match motif shapes, size, spacing, repetition and colours.

STRICT PRODUCT FIDELITY: Treat the uploaded images as the source of truth. Do not redesign, simplify, invent, omit, recolour, replace or embellish any saree detail. Preserve the original saree appearance as closely as possible. Include a matching blouse; do not omit the blouse. The model must wear the saree correctly, with realistic draping, pleats and pallu placement.

PHOTOSHOOT: Full-length adult Indian fashion model, natural elegant pose, premium studio fashion photography, soft professional lighting, realistic skin texture, natural anatomy and hands, crisp fabric detail, high-resolution commercial catalogue quality. Neutral uncluttered background, tasteful styling and minimal jewellery so the saree remains the focus. Show the complete outfit from head to toe.

Avoid: AI-looking skin, illustration, CGI, distorted anatomy, extra fingers, cropped feet, cropped saree, blurry fabric, text, watermark, added patterns, incorrect border, missing pallu details, or any changes to the reference saree. Output one clean, realistic catalogue photograph.`;

const parts = [
  {
    id: "body",
    name: "Saree Body",
    desc: "Main fabric, colour and texture",
    icon: "🧵",
  },
  {
    id: "border",
    name: "Border",
    desc: "Edge design, width and zari",
    icon: "✨",
  },
  {
    id: "pallu",
    name: "Pallu",
    desc: "Decorative end and detailed patterns",
    icon: "👘",
  },
  {
    id: "motifs",
    name: "Motifs",
    desc: "Individual patterns and repetitions",
    icon: "🌸",
  },
];

async function validateImage(file) {
  const errors = [];
  const warnings = [];

  if (!file || !file.type.startsWith("image/")) {
    return {
      score: 0,
      passed: false,
      errors: ["Invalid image file"],
      warnings: [],
    };
  }

  if (file.size > 15 * 1024 * 1024) {
    return {
      score: 0,
      passed: false,
      errors: ["File exceeds 15 MB"],
      warnings: [],
    };
  }

  const image = new Image();
  const url = URL.createObjectURL(file);

  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = url;
    });

    const width = image.naturalWidth;
    const height = image.naturalHeight;

    if (width < 250 || height < 200) {
      errors.push("Image is too small to inspect reliably");
    } else if (width < 800 || height < 600) {
      warnings.push(
        "Higher resolution is recommended for final generation"
      );
    }

    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 256 / Math.max(width, height));

    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));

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

    const gray = new Float32Array(canvas.width * canvas.height);

    let brightnessSum = 0;
    let brightnessSquaredSum = 0;

    for (let i = 0; i < pixels.length; i += 4) {
      const value =
        0.299 * pixels[i] +
        0.587 * pixels[i + 1] +
        0.114 * pixels[i + 2];

      const index = i / 4;
      gray[index] = value;
      brightnessSum += value;
      brightnessSquaredSum += value * value;
    }

    const total = gray.length;
    const brightness = brightnessSum / total;

    const variance = Math.max(
      0,
      brightnessSquaredSum / total - brightness * brightness
    );

    const contrast = Math.sqrt(variance);

    let gradientSum = 0;
    let gradientCount = 0;

    for (let y = 1; y < canvas.height - 1; y++) {
      for (let x = 1; x < canvas.width - 1; x++) {
        const i = y * canvas.width + x;

        const gradient =
          Math.abs(gray[i + 1] - gray[i - 1]) +
          Math.abs(
            gray[i + canvas.width] -
              gray[i - canvas.width]
          );

        gradientSum += gradient;
        gradientCount++;
      }
    }

    const sharpness = gradientCount
      ? gradientSum / gradientCount
      : 0;

    let resolutionScore = 0;

    if (width >= 1200 && height >= 900) resolutionScore = 30;
    else if (width >= 800 && height >= 600) resolutionScore = 25;
    else if (width >= 400 && height >= 250) resolutionScore = 20;
    else if (width >= 300 && height >= 200) resolutionScore = 15;
    else if (width >= 250 && height >= 200) resolutionScore = 10;

    let detailScore = 5;

    if (sharpness >= 15) detailScore = 25;
    else if (sharpness >= 8) detailScore = 23;
    else if (sharpness >= 4) detailScore = 20;
    else if (sharpness >= 2) detailScore = 12;

    let exposureScore = 5;

    if (brightness >= 25 && brightness <= 225) exposureScore = 25;
    else if (brightness >= 15 && brightness <= 235) exposureScore = 15;

    let contrastScore = 5;

    if (contrast >= 30) contrastScore = 20;
    else if (contrast >= 15) contrastScore = 15;
    else if (contrast >= 8) contrastScore = 12;

    const score = Math.min(
      100,
      resolutionScore + detailScore + exposureScore + contrastScore
    );

    if (sharpness < 1.5) errors.push("Image is extremely blurry");
    if (brightness < 15) errors.push("Image is too dark to inspect");
    if (brightness > 235)
      errors.push("Image is severely overexposed");

    if (width < 250 || height < 200)
      errors.push("Image dimensions are insufficient");

    if (sharpness < 4)
      warnings.push(
        "Some fine fabric details may be difficult to inspect"
      );

    if (brightness < 35)
      warnings.push(
        "Dark lighting detected; details may be less visible"
      );

    if (brightness > 210)
      warnings.push(
        "Bright lighting may hide some fine details"
      );

    if (contrast < 15)
      warnings.push("Low contrast detected");

    if (width < 800 || height < 600)
      warnings.push(
        "Use a higher resolution image for final generation"
      );

    if (file.size < 30 * 1024)
      warnings.push("File size is unusually small");

    return {
      score,
      passed: score >= 80 && errors.length === 0,
      width,
      height,
      size: file.size,
      sharpness: Math.round(sharpness * 100) / 100,
      brightness: Math.round(brightness),
      contrast: Math.round(contrast),
      errors,
      warnings,
    };
  } catch {
    return {
      score: 0,
      passed: false,
      errors: ["Image decoding failed. Please upload another image."],
      warnings: [],
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function formatSize(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2) + " MB";
}

export default function App() {
  const [uploads, setUploads] = useState({});
  const [validating, setValidating] = useState({});
  const [results, setResults] = useState({});
  const [analyses, setAnalyses] = useState({});
  const [analyzing, setAnalyzing] = useState({});
  const [dragging, setDragging] = useState(null);
  const [reviewed, setReviewed] = useState({});
  const [reviewResult, setReviewResult] = useState(null);
  const [generatedImage, setGeneratedImage] = useState(null);
  const [generatedImageError, setGeneratedImageError] =
    useState(false);
  const [generationMessage, setGenerationMessage] = useState("");
  const [generating, setGenerating] = useState(false);

  async function handleUpload(part, file) {
    if (!file) return;

    setValidating((prev) => ({ ...prev, [part]: true }));
    setAnalyzing((prev) => ({ ...prev, [part]: true }));

    setResults((prev) => ({ ...prev, [part]: null }));
    setAnalyses((prev) => ({ ...prev, [part]: null }));
    setReviewed((prev) => ({ ...prev, [part]: false }));
    setReviewResult(null);

    const validation = await validateImage(file);

    let analysis = null;

    try {
      analysis = await analyzeSareeImage(file, part);
    } catch (error) {
      console.error("Analysis error:", error);
    }

    setUploads((prev) => {
      if (prev[part]?.preview) {
        URL.revokeObjectURL(prev[part].preview);
      }

      return {
        ...prev,
        [part]: {
          file,
          preview: URL.createObjectURL(file),
        },
      };
    });

    setResults((prev) => ({ ...prev, [part]: validation }));
    setAnalyses((prev) => ({ ...prev, [part]: analysis }));

    setValidating((prev) => ({ ...prev, [part]: false }));
    setAnalyzing((prev) => ({ ...prev, [part]: false }));
  }

  function removeUpload(part) {
    setReviewResult(null);

    setUploads((prev) => {
      if (prev[part]?.preview) {
        URL.revokeObjectURL(prev[part].preview);
      }

      const updated = { ...prev };
      delete updated[part];
      return updated;
    });

    setResults((prev) => {
      const updated = { ...prev };
      delete updated[part];
      return updated;
    });

    setAnalyses((prev) => {
      const updated = { ...prev };
      delete updated[part];
      return updated;
    });

    setReviewed((prev) => {
      const updated = { ...prev };
      delete updated[part];
      return updated;
    });
  }

  const uploadedCount = Object.keys(uploads).length;
  const passedCount = Object.values(results).filter(
    (r) => r?.passed
  ).length;

  const allUploaded = uploadedCount === 4;
  const allPassed = allUploaded && passedCount === 4;

  const analyzedCount = Object.values(analyses).filter(Boolean).length;
  const reviewedCount = Object.values(reviewed).filter(Boolean).length;

  const allAnalyzed = allPassed && analyzedCount === 4;
  const allReviewed = allAnalyzed && reviewedCount === 4;

  async function startPhotoshoot() {
    if (!reviewResult || reviewResult.status !== "APPROVED") {
      setGenerationMessage(
        "Complete and pass the final review before generating."
      );
      return;
    }

    if (Object.keys(uploads).length !== 4) {
      setGenerationMessage("All four reference images are required.");
      return;
    }

    setGenerating(true);

    setGenerationMessage(
      "Sending your four references to the AI photoshoot engine. This may take a few minutes..."
    );

    setGeneratedImage(null);
    setGeneratedImageError(false);

    try {
      const formData = new FormData();

      for (const part of parts) {
        formData.append(
          "images",
          uploads[part.id].file,
          uploads[part.id].file.name
        );
      }

      const promptWithSpecification =
        standardPhotoshootPrompt +
        "\n\nAPPROVED REFERENCE ANALYSIS (additional guidance only; the uploaded photos remain the visual source of truth):\n" +
        JSON.stringify(reviewResult.specification, null, 2);

      formData.append("prompt", promptWithSpecification);

      // FIXED API: Always connects to the deployed Render backend.
      console.log("Connecting to backend:", API_BASE_URL);

      const response = await fetch(`${API_BASE_URL}/api/generate`, {
        method: "POST",
        body: formData,
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          result.error ||
            result.details ||
            `Generation request failed (${response.status}).`
        );
      }

      if (!result.image) {
        throw new Error("The AI service returned no image.");
      }

      setGeneratedImage({
        src: result.image,
        name: "saree-photoshoot.png",
        isDefault: false,
      });

      setGenerationMessage(
        "Photoshoot generated successfully. Review the image below and download it when ready."
      );
    } catch (error) {
      console.error("Photoshoot generation failed:", error);

      setGenerationMessage(
        error.message || "Generation failed. Please try again."
      );
    } finally {
      setGenerating(false);
    }
  }

  function handleGeneratedImageUpload(file) {
    if (!file || !file.type.startsWith("image/")) return;

    setGeneratedImage({
      src: URL.createObjectURL(file),
      name: file.name,
      isDefault: false,
    });

    setGeneratedImageError(false);
  }

  function runFinalReview() {
    const report = reviewSaree(uploads, results, analyses, reviewed);
    setReviewResult(report);
  }

  function downloadReviewJSON() {
    if (!reviewResult) return;

    const content = JSON.stringify(reviewResult, null, 2);
    const blob = new Blob([content], {
      type: "application/json",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "saree-reference-review.json";

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const averageScore =
    uploadedCount > 0
      ? Math.round(
          Object.values(results).reduce(
            (sum, r) => sum + (r?.score || 0),
            0
          ) / uploadedCount
        )
      : 0;

  return (
    <div className="min-h-screen bg-[#f7f4ef] text-[#30251f]">
      <header className="border-b border-[#e5ddd2] bg-white/80 px-6 py-5">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">
              Saree Intelligence Studio
            </h1>

            <p className="mt-1 text-xs tracking-widest text-[#88796b]">
              REFERENCE VALIDATION · IMAGE ANALYSIS
            </p>
          </div>

          <span className="rounded-full border border-[#dfd3c5] px-3 py-1 text-xs">
            CLOUD ENGINE
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-10">
        <section className="mb-8">
          <p className="mb-3 text-xs font-semibold tracking-[0.2em] text-[#9b7960]">
            STEP 01 / INPUT VERIFICATION
          </p>

          <h2 className="text-3xl font-semibold tracking-tight">
            Upload your saree references
          </h2>

          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#786b60]">
            Each image is independently checked for quality and processed
            using local computer vision to extract colour, texture and
            visual characteristics.
          </p>
        </section>

        <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-4">
          <div className="rounded-2xl border border-[#e5ddd2] bg-white p-5">
            <p className="text-xs text-[#897b6d]">UPLOADED</p>
            <p className="mt-2 text-3xl font-semibold">
              {uploadedCount} / 4
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5ddd2] bg-white p-5">
            <p className="text-xs text-[#897b6d]">VALIDATED</p>
            <p className="mt-2 text-3xl font-semibold">
              {passedCount} / 4
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5ddd2] bg-white p-5">
            <p className="text-xs text-[#897b6d]">ANALYZED</p>
            <p className="mt-2 text-3xl font-semibold">
              {analyzedCount} / 4
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5ddd2] bg-white p-5">
            <p className="text-xs text-[#897b6d]">REVIEWED</p>
            <p className="mt-2 text-3xl font-semibold">
              {reviewedCount} / 4
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {parts.map((part) => {
            const upload = uploads[part.id];
            const result = results[part.id];
            const analysis = analyses[part.id];
            const busy = validating[part.id];
            const isAnalyzing = analyzing[part.id];

            return (
              <div
                key={part.id}
                className="overflow-hidden rounded-2xl border border-[#e5ddd2] bg-white"
              >
                <div className="flex items-center justify-between border-b border-[#eee7df] p-5">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{part.icon}</span>

                    <div>
                      <h3 className="font-semibold">{part.name}</h3>
                      <p className="text-xs text-[#897b6d]">
                        {part.desc}
                      </p>
                    </div>
                  </div>

                  {result && (
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        result.passed
                          ? "bg-green-100 text-green-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {result.passed ? "PASSED" : "REJECTED"}
                    </span>
                  )}
                </div>

                <div className="p-5">
                  {!upload ? (
                    <label
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragging(part.id);
                      }}
                      onDragLeave={() => setDragging(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragging(null);
                        handleUpload(part.id, e.dataTransfer.files[0]);
                      }}
                      className={`flex min-h-56 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                        dragging === part.id
                          ? "border-[#8e6e55] bg-[#f3ece5]"
                          : "border-[#e2d7ca] hover:border-[#b99b80] hover:bg-[#faf7f3]"
                      }`}
                    >
                      <span className="text-4xl">↑</span>

                      <p className="mt-3 font-medium">
                        Drop image here or browse
                      </p>

                      <p className="mt-2 text-xs text-[#897b6d]">
                        JPG · PNG · WEBP · Max 15 MB
                      </p>

                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) =>
                          handleUpload(part.id, e.target.files[0])
                        }
                      />
                    </label>
                  ) : (
                    <div>
                      <div className="overflow-hidden rounded-xl bg-[#f3eee8]">
                        <img
                          src={upload.preview}
                          alt={part.name}
                          className="h-64 w-full object-contain"
                        />
                      </div>

                      <div className="mt-3 flex items-center justify-between text-xs text-[#897b6d]">
                        <span className="truncate pr-2">
                          {upload.file.name}
                        </span>

                        <span>{formatSize(upload.file.size)}</span>
                      </div>

                      <button
                        onClick={() => removeUpload(part.id)}
                        className="mt-3 text-xs text-red-600 hover:underline"
                      >
                        Remove and re-upload
                      </button>
                    </div>
                  )}

                  {busy && (
                    <div className="mt-4 rounded-lg bg-[#f5f0ea] p-3 text-sm">
                      Validating image quality...
                    </div>
                  )}

                  {result && (
                    <div className="mt-4 rounded-xl bg-[#f8f5f1] p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">
                          Image quality score
                        </span>

                        <span className="text-xl font-semibold">
                          {result.score}%
                        </span>
                      </div>

                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e6ddd3]">
                        <div
                          className={`h-full rounded-full ${
                            result.passed
                              ? "bg-green-600"
                              : "bg-red-500"
                          }`}
                          style={{ width: `${result.score}%` }}
                        />
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-[#786b60]">
                        <p>
                          Resolution: {result.width} × {result.height}
                        </p>
                        <p>Brightness: {result.brightness}/255</p>
                        <p>Sharpness: {result.sharpness}</p>
                        <p>Contrast: {result.contrast}</p>
                      </div>

                      {result.errors?.length > 0 && (
                        <div className="mt-3 text-xs text-red-700">
                          <p className="font-semibold">Critical issues</p>

                          {result.errors.map((error, i) => (
                            <p key={i}>• {error}</p>
                          ))}
                        </div>
                      )}

                      {result.warnings?.length > 0 && (
                        <div className="mt-3 text-xs text-amber-700">
                          <p className="font-semibold">
                            Recommendations
                          </p>

                          {result.warnings.map((warning, i) => (
                            <p key={i}>• {warning}</p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {isAnalyzing && (
                    <div className="mt-4 rounded-xl bg-[#f5f0ea] p-4 text-sm">
                      Extracting colour and texture characteristics...
                    </div>
                  )}

                  {analysis && (
                    <div className="mt-4 rounded-xl border border-[#e5ddd2] bg-white p-4">
                      <div className="flex items-center justify-between">
                        <h4 className="font-semibold">
                          Analysis Report
                        </h4>

                        <span className="rounded-full bg-[#eee7df] px-2 py-1 text-xs">
                          Local CV
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        {analysis.dominantColors.map((color, i) => (
                          <span
                            key={i}
                            className="rounded-full bg-[#f5f0ea] px-3 py-1 text-xs"
                          >
                            {color.name} · {color.percentage}%
                          </span>
                        ))}
                      </div>

                      <div className="mt-4 space-y-2 text-sm">
                        {analysis.observations.map(
                          (observation, i) => (
                            <p key={i} className="text-[#62564c]">
                              • {observation}
                            </p>
                          )
                        )}
                      </div>

                      <div className="mt-4 rounded-lg bg-[#faf7f3] p-3 text-xs text-[#897b6d]">
                        <p>Brightness: {analysis.brightness}/255</p>
                        <p>Texture measurement: {analysis.textureScore}</p>
                        <p>{analysis.note}</p>
                      </div>

                      <label className="mt-4 flex cursor-pointer items-start gap-2 rounded-lg border border-[#e5ddd2] p-3 text-sm">
                        <input
                          type="checkbox"
                          checked={!!reviewed[part.id]}
                          onChange={(e) =>
                            setReviewed((prev) => ({
                              ...prev,
                              [part.id]: e.target.checked,
                            }))
                          }
                          className="mt-1 accent-[#8e6e55]"
                        />

                        <span>
                          I have reviewed this report and confirm it is
                          ready for the next stage.
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <section className="mt-8 rounded-2xl border border-[#e5ddd2] bg-white p-6">
          <h3 className="font-semibold">Pipeline status</h3>

          <div className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between">
              <span>Stage 1 — Image Validation</span>
              <span>{allPassed ? "✓ Complete" : "In progress"}</span>
            </div>

            <div className="flex justify-between">
              <span>Stage 2 — Local Image Analysis</span>
              <span>{allAnalyzed ? "✓ Complete" : "In progress"}</span>
            </div>

            <div className="flex justify-between">
              <span>Stage 3 — Human Review</span>
              <span>{allReviewed ? "✓ Complete" : "Pending"}</span>
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-[#e8ddd0] bg-[#faf7f3] p-4 text-sm text-[#786b60]">
            {!allPassed
              ? "All four references must pass validation first."
              : !allAnalyzed
              ? "Image analysis is in progress or incomplete."
              : !allReviewed
              ? "Review each analysis report and confirm the findings."
              : "All four references have been validated, analyzed and reviewed. Ready for the next pipeline stage."}
          </div>

          <button
            onClick={runFinalReview}
            disabled={!allReviewed}
            className={`mt-5 w-full rounded-xl px-5 py-3 text-sm font-semibold transition ${
              allReviewed
                ? "bg-[#30251f] text-white hover:bg-[#4a392f]"
                : "cursor-not-allowed bg-[#e8ddd0] text-[#9b8b7b]"
            }`}
          >
            {reviewResult
              ? "Run Final Review Again"
              : "Run Final Review"}
          </button>

          {!allReviewed && (
            <p className="mt-2 text-xs text-[#897b6d]">
              Complete all four image validations, analyses and human
              confirmations to enable final review.
            </p>
          )}
        </section>

        {reviewResult && (
          <section className="mt-6 rounded-2xl border border-[#e5ddd2] bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold tracking-[0.2em] text-[#9b7960]">
                  STEP 04 / FINAL REVIEW
                </p>

                <h3 className="mt-2 text-xl font-semibold">
                  Reviewer Agent Report
                </h3>

                <p className="mt-1 text-xs text-[#897b6d]">
                  Completed:{" "}
                  {new Date(reviewResult.timestamp).toLocaleString()}
                </p>
              </div>

              <span
                className={`rounded-full px-3 py-2 text-sm font-semibold ${
                  reviewResult.status === "APPROVED"
                    ? "bg-green-100 text-green-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {reviewResult.status}
              </span>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                [
                  "References",
                  reviewResult.summary.referencesProvided + " / 4",
                ],
                [
                  "Validated",
                  reviewResult.summary.referencesValidated + " / 4",
                ],
                [
                  "Analysed",
                  reviewResult.summary.reportsGenerated + " / 4",
                ],
                [
                  "Human confirmed",
                  reviewResult.summary.humanConfirmed + " / 4",
                ],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-[#f8f5f1] p-4">
                  <p className="text-xs text-[#897b6d]">{label}</p>
                  <p className="mt-2 text-xl font-semibold">{value}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3">
              {[
                ["Warnings", reviewResult.summary.warnings],
                ["Review items", reviewResult.summary.reviewItems],
                ["Critical issues", reviewResult.summary.criticalIssues],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-xl border border-[#e5ddd2] p-3"
                >
                  <p className="text-xs text-[#897b6d]">{label}</p>
                  <p className="mt-1 text-lg font-semibold">{value}</p>
                </div>
              ))}
            </div>

            {reviewResult.missing.length > 0 && (
              <div className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">
                <h4 className="font-semibold">Missing information</h4>

                {reviewResult.missing.map((item, index) => (
                  <p key={index} className="mt-1">
                    • {item}
                  </p>
                ))}
              </div>
            )}

            {reviewResult.findings.length > 0 ? (
              <div className="mt-5 rounded-xl bg-[#faf7f3] p-4">
                <h4 className="font-semibold">Reviewer findings</h4>

                <div className="mt-2 space-y-2 text-sm">
                  {reviewResult.findings.map((item, index) => (
                    <div key={index} className="flex gap-2">
                      <span
                        className={`mt-0.5 rounded px-2 py-0.5 text-xs font-semibold ${
                          item.severity === "critical"
                            ? "bg-red-100 text-red-800"
                            : item.severity === "warning"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-blue-100 text-blue-800"
                        }`}
                      >
                        {item.severity.toUpperCase()}
                      </span>

                      <p>{item.message}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-5 rounded-xl bg-green-50 p-4 text-sm text-green-800">
                No reviewer findings were recorded.
              </div>
            )}

            <div className="mt-5">
              <h4 className="font-semibold">
                Structured Saree Specification
              </h4>

              <p className="mt-1 text-xs text-[#897b6d]">
                Pixel-derived properties and reference metadata for
                each uploaded component.
              </p>

              <div className="mt-3 space-y-3">
                {Object.entries(reviewResult.specification).map(
                  ([partId, spec]) => (
                    <div
                      key={partId}
                      className="rounded-xl border border-[#e5ddd2] p-4"
                    >
                      <h5 className="font-medium">{spec.component}</h5>

                      <div className="mt-2 flex flex-wrap gap-2">
                        {spec.dominantColors.map((color, index) => (
                          <span
                            key={index}
                            className="rounded-full bg-[#f5f0ea] px-3 py-1 text-xs"
                          >
                            {color.name} · {color.percentage}%
                          </span>
                        ))}
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-[#786b60] md:grid-cols-3">
                        <p>Resolution: {spec.referenceResolution}</p>
                        <p>Validation: {spec.validationScore}%</p>
                        <p>Brightness: {spec.brightness}/255</p>
                        <p>Texture score: {spec.textureScore}</p>
                        <p>Texture: {spec.textureDescription}</p>
                        <p>
                          Gold-like pixels:{" "}
                          {spec.goldLikeColorPercentage}%
                        </p>
                        <p>
                          Colour variation:{" "}
                          {spec.colorfulPixelPercentage}%
                        </p>
                        <p>
                          Human confirmed:{" "}
                          {spec.humanConfirmed ? "Yes" : "No"}
                        </p>
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-[#e5ddd2] bg-[#faf7f3] p-4">
              <h4 className="font-semibold">System limitations</h4>

              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[#786b60]">
                {reviewResult.limitations.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          </section>
        )}

        <section className="mt-8 rounded-2xl border border-[#e5ddd2] bg-white p-6">
          <p className="text-xs font-semibold tracking-[0.2em] text-[#9b7960]">
            STEP 05 / PHOTOSHOOT GENERATION
          </p>

          <h3 className="mt-2 text-xl font-semibold">
            Create your photoshoot
          </h3>

          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#786b60]">
            The approved references and standardized photoshoot
            instructions are sent securely to our AI generation service.
          </p>

          <button
            onClick={startPhotoshoot}
            disabled={
              !reviewResult ||
              reviewResult.status !== "APPROVED" ||
              generating
            }
            className={`mt-5 w-full rounded-xl px-5 py-4 text-sm font-semibold transition ${
              reviewResult?.status === "APPROVED" && !generating
                ? "bg-[#30251f] text-white hover:bg-[#4a392f]"
                : "cursor-not-allowed bg-[#e8ddd0] text-[#9b8b7b]"
            }`}
          >
            {generating
              ? "Generating Photoshoot..."
              : generatedImage
              ? "✨ Generate Another Photoshoot"
              : "✨ Generate Photoshoot"}
          </button>

          {!reviewResult ||
          reviewResult.status !== "APPROVED" ? (
            <p className="mt-3 text-xs leading-5 text-[#786b60]">
              Run and pass the final review to enable AI generation.
            </p>
          ) : null}
        </section>

        <section className="mt-8 rounded-2xl border border-[#e5ddd2] bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold tracking-[0.2em] text-[#9b7960]">
                STEP 06 / GENERATION OUTPUT
              </p>

              <h3 className="mt-2 text-xl font-semibold">
                AI Photoshoot Result
              </h3>

              <p className="mt-2 max-w-2xl text-sm leading-6 text-[#786b60]">
                Your generated photoshoot appears here automatically.
                No external generator or manual upload is required.
              </p>
            </div>

            <span className="rounded-full border border-[#dfd3c5] px-3 py-1 text-xs">
              {generating
                ? "GENERATING"
                : generatedImage
                ? "READY"
                : "AWAITING GENERATION"}
            </span>
          </div>

          <div className="mt-5 overflow-hidden rounded-xl bg-[#f3eee8]">
            {generating ? (
              <div className="flex min-h-80 flex-col items-center justify-center p-8 text-center">
                <div className="h-12 w-12 animate-spin rounded-full border-4 border-[#dfd3c5] border-t-[#8e6e55]" />

                <p className="mt-5 font-medium">
                  Creating your photoshoot
                </p>

                <p className="mt-2 max-w-md text-sm text-[#786b60]">
                  The AI is combining your four saree references into a
                  realistic catalogue image. Please keep this page open.
                </p>
              </div>
            ) : generatedImage ? (
              <img
                src={generatedImage.src}
                alt="AI-generated saree photoshoot"
                className="mx-auto max-h-[900px] w-full object-contain"
              />
            ) : (
              <div className="flex min-h-64 flex-col items-center justify-center p-8 text-center">
                <span className="text-4xl">✨</span>

                <p className="mt-3 font-medium">
                  Your photoshoot will appear here
                </p>

                <p className="mt-2 max-w-xl text-sm text-[#786b60]">
                  Upload, validate, analyze and approve all four saree
                  references, then click Generate Photoshoot.
                </p>
              </div>
            )}
          </div>

          {generationMessage && (
            <div
              className={`mt-4 rounded-xl p-4 text-sm leading-6 ${
                generating
                  ? "bg-[#faf7f3] text-[#786b60]"
                  : generatedImage
                  ? "bg-green-50 text-green-800"
                  : "bg-amber-50 text-amber-900"
              }`}
            >
              {generationMessage}
            </div>
          )}

          {generatedImage && !generating && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                onClick={() => {
                  const link = document.createElement("a");

                  link.href = generatedImage.src;
                  link.download =
                    generatedImage.name || "saree-photoshoot.png";

                  document.body.appendChild(link);
                  link.click();
                  link.remove();
                }}
                className="inline-flex rounded-xl bg-[#30251f] px-5 py-3 text-sm font-semibold text-white hover:bg-[#4a392f]"
              >
                Download Photoshoot Image
              </button>

              <span className="text-xs text-[#897b6d]">
                Generated image · ready to save
              </span>
            </div>
          )}
        </section>

        <footer className="mt-10 border-t border-[#e5ddd2] pt-5 text-xs text-[#97887a]">
          Saree Intelligence Studio · Reference Validation · AI
          Photoshoot Generation
        </footer>
      </main>
    </div>
  );
}