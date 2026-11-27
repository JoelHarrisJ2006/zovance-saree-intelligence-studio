
import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import multer from "multer";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// CORS configuration
const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  process.env.FRONTEND_URL,
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Origin not allowed by CORS"));
      }
    },
  })
);

app.use(express.json({ limit: "20mb" }));

// Image upload configuration
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 4,
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Only image files are accepted."));
    }
  },
});

// Health check
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    message: "Saree Intelligence Studio backend is running.",
  });
});

// Image generation
app.post("/api/generate", upload.any(), async (req, res) => {
  try {
    const apiKey = process.env.POLLINATIONS_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "Pollinations API key is missing.",
      });
    }

    const uploadedFiles = req.files || [];

    if (uploadedFiles.length !== 4) {
      return res.status(400).json({
        error: `Exactly 4 images required. Received ${uploadedFiles.length}.`,
      });
    }

    const prompt =
      req.body.prompt ||
      req.body.promptText ||
      req.body.generationPrompt ||
      req.body.finalPrompt ||
      "";

    if (!prompt.trim()) {
      return res.status(400).json({
        error: "Generation prompt is missing.",
      });
    }

    console.log("----------------------------------");
    console.log("SAREE GENERATION REQUEST");
    console.log("Images:", uploadedFiles.length);
    console.log("Model: bytedance/seedream-4.0");
    console.log("----------------------------------");

    const formData = new FormData();

    for (const file of uploadedFiles) {
      const imageBlob = new Blob([file.buffer], {
        type: file.mimetype,
      });

      formData.append("image", imageBlob, file.originalname);
    }

    formData.append("model", "bytedance/seedream-4.0");
    formData.append("prompt", prompt);
    formData.append("n", "1");
    formData.append("size", "1024x1024");

    const controller = new AbortController();

    const timeout = setTimeout(() => {
      controller.abort();
    }, 180000);

    let response;

    try {
      response = await fetch(
        "https://gen.pollinations.ai/v1/images/edits",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
          body: formData,
          signal: controller.signal,
        }
      );
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      const errorText = await response.text();

      console.error("Pollinations error:", errorText);

      return res.status(response.status).json({
        error: "Image generation failed.",
        details: errorText,
      });
    }

    const contentType = response.headers.get("content-type") || "";

    let generatedImage;

    if (contentType.includes("application/json")) {
      const result = await response.json();

      const imageData =
        result?.data?.[0]?.b64_json ||
        result?.data?.[0]?.base64 ||
        result?.image ||
        result?.images?.[0];

      const imageUrl =
        result?.data?.[0]?.url ||
        result?.url ||
        result?.image_url;

      if (imageData) {
        generatedImage = imageData.startsWith("data:image/")
          ? imageData
          : `data:image/png;base64,${imageData}`;
      } else if (imageUrl) {
        const imageResponse = await fetch(imageUrl);

        if (!imageResponse.ok) {
          throw new Error("Could not download generated image.");
        }

        const imageBuffer = Buffer.from(
          await imageResponse.arrayBuffer()
        );

        const imageMime =
          imageResponse.headers.get("content-type") || "image/png";

        generatedImage = `data:${imageMime};base64,${imageBuffer.toString("base64")}`;
      }
    } else if (contentType.startsWith("image/")) {
      const imageBuffer = Buffer.from(
        await response.arrayBuffer()
      );

      generatedImage = `data:${contentType};base64,${imageBuffer.toString("base64")}`;
    }

    if (!generatedImage) {
      throw new Error("No usable generated image was returned.");
    }

    console.log("Image generated successfully!");

    res.json({
      success: true,
      image: generatedImage,
      model: "bytedance/seedream-4.0",
      message: "Photoshoot generated successfully.",
    });
  } catch (error) {
    console.error("Generation error:", error);

    if (error.name === "AbortError") {
      return res.status(504).json({
        error: "Generation timed out. Please try again.",
      });
    }

    res.status(500).json({
      error: error.message || "Generation failed.",
    });
  }
});

// Error handler
app.use((error, req, res, next) => {
  console.error("Server error:", error);

  res.status(400).json({
    error: error.message || "Request error.",
  });
});

// Start server
app.listen(PORT, () => {
  console.log("==================================");
  console.log("Saree Intelligence Studio Backend");
  console.log(`Server running: http://localhost:${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/api/health`);
  console.log("==================================");
});
