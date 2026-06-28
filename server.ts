import "dotenv/config";
import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type, Schema } from "@google/genai";
import multer from "multer";

if (process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON) {
  const credsPath = path.join(process.cwd(), 'service-account.json');
  fs.writeFileSync(credsPath, process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON);
  process.env.GOOGLE_APPLICATION_CREDENTIALS = credsPath;
}

const app = express();
const PORT = 3000;

const uploadDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}
app.use("/uploads", express.static(uploadDir));

const upload = multer({ storage: multer.memoryStorage() });

const diskUpload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, cb) => {
      // sanitize filename
      const safeName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, "_");
      cb(null, `${Date.now()}-${safeName}`);
    }
  })
});

// API routes FIRST
app.post("/api/upload", diskUpload.single("image"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No image uploaded" });
  }
  res.json({ url: `/uploads/${req.file.filename}` });
});

app.post("/api/analyze-incident", upload.single("image"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No image uploaded" });
    }

    const additionalText = req.body.text || "";
    const locationInfo = req.body.location || "";

    let ai: GoogleGenAI;
    if (process.env.GOOGLE_CLOUD_PROJECT && process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      ai = new GoogleGenAI({
        enterprise: true,
        project: process.env.GOOGLE_CLOUD_PROJECT,
        location: process.env.GOOGLE_CLOUD_LOCATION || 'us-central1'
      });
    } else {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "No API key or Vertex credentials configured." });
      }
      ai = new GoogleGenAI({ apiKey });
    }

    const responseSchema: Schema = {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description: "Must map exclusively to choices: Pothole, Water Leakage, Damaged Streetlight, Waste Accumulation, Structural Infrastructure Failure, Other"
        },
        suggested_ministry: {
          type: Type.STRING,
          description: "Must map exclusively to choices: Home & Vigilance, Finance, Local Self Government (LSGD), Health & Family Welfare, General & Higher Education, Industries & Commerce, Revenue, Food Civil Supplies & Consumer Affairs, Public Works Department (PWD), Agriculture Development & Farmers Welfare, Fisheries & Ports"
        },
        ai_prefilled_description: {
          type: Type.STRING,
          description: "Objective, 2-to-3 sentence detailed summary describing the visual damage severity, location context from visual clues, user provided text, and impact on pedestrian/vehicular safety."
        },
        pii_detected: {
          type: Type.BOOLEAN
        },
        state: {
          type: Type.STRING,
          description: "Identify the state in India based on the location provided. If unknown, output 'Unknown'. Must be a valid Indian state name."
        },
        pii_redaction_bounding_boxes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              box_label: {
                type: Type.STRING,
                description: "Face or License_Plate"
              },
              coordinates_normalized: {
                type: Type.ARRAY,
                items: { type: Type.NUMBER },
                description: "[ymin, xmin, ymax, xmax]"
              }
            }
          }
        }
      },
      required: ["category", "suggested_ministry", "ai_prefilled_description", "pii_detected", "state", "pii_redaction_bounding_boxes"]
    };

    const promptText = `Analyze this incident report image along with the user provided description: "${additionalText}" and location context: "${locationInfo}". Classify the issue, suggest the responsible department, identify the state, and generate a prefilled detailed description incorporating both the image, the text, and location.`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                data: req.file.buffer.toString("base64"),
                mimeType: req.file.mimetype,
              }
            },
            {
              text: promptText + `\n\nYou are the automation backend routing engine for the Community Hero Web App. Your task is to process a citizen's municipal issue image upload payload. Analyze the image contents and return a strictly validated JSON structure matching the schema specification. Ensure your text outputs are objective, matter-of-fact descriptions suitable for formal civic reporting text fields.`
            }
          ]
        }
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: responseSchema,
      }
    });

    let responseText = response.text || "{}";
    responseText = responseText.replace(/^```json\s*/, "").replace(/```$/, "").trim();
    res.json(JSON.parse(responseText));

  } catch (error) {
    console.error("Gemini API Error:", error);
    res.status(500).json({ error: "Failed to process image" });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.use('/api', (err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('API Error Middleware:', err);
    res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
