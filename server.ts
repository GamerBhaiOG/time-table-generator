import express from "express";
import path from "path";
import fs from "fs/promises";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

interface SnapshotRecord {
  id: string;
  name: string;
  updatedAt: string;
  data: {
    institution: { id: string; name: string; type: string } | null;
    classGroups: unknown[];
    divisions: unknown[];
    subjects: unknown[];
    scheduleConfigs: Record<string, unknown>;
    timetables: Record<string, unknown>;
    timetablePreset?: string;
  };
}

const DATA_DIR = path.resolve(process.cwd(), "data");
const SNAPSHOTS_FILE = path.resolve(DATA_DIR, "snapshots.json");
const SETTINGS_FILE = path.resolve(DATA_DIR, "settings.json");
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const MAX_SNAPSHOTS = 100;
const ALLOWED_IMAGE_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB decoded binary limit

function assertSafeDataPath(targetPath: string) {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error("Invalid storage path");
  }
  return resolved;
}

async function readSnapshots(): Promise<SnapshotRecord[]> {
  const filePath = assertSafeDataPath(SNAPSHOTS_FILE);
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const raw = await fs.readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return [];
    }
    console.error("Failed to read snapshots:", err);
    return [];
  }
}

async function writeSnapshots(snapshots: SnapshotRecord[]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const filePath = assertSafeDataPath(SNAPSHOTS_FILE);
  const tempPath = assertSafeDataPath(path.join(DATA_DIR, `snapshots.${Date.now()}.tmp.json`));
  await fs.writeFile(tempPath, JSON.stringify(snapshots, null, 2), "utf-8");
  await fs.rename(tempPath, filePath);
}

interface AppSettingsRecord {
  geminiApiKey?: string;
}

async function readSettings(): Promise<AppSettingsRecord> {
  const filePath = assertSafeDataPath(SETTINGS_FILE);
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const raw = await fs.readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as AppSettingsRecord)
      : {};
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return {};
    }
    console.error("Failed to read settings:", err);
    return {};
  }
}

async function writeSettings(settings: AppSettingsRecord): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const filePath = assertSafeDataPath(SETTINGS_FILE);
  const tempPath = assertSafeDataPath(path.join(DATA_DIR, `settings.${Date.now()}.tmp.json`));
  await fs.writeFile(tempPath, JSON.stringify(settings, null, 2), "utf-8");
  await fs.rename(tempPath, filePath);
}

function maskApiKey(key: string): string {
  if (key.length <= 10) return "••••••••";
  return `${key.slice(0, 6)}••••${key.slice(-4)}`;
}

async function resolveGeminiApiKey(): Promise<{
  apiKey: string | null;
  source: "settings" | "env" | null;
}> {
  const settings = await readSettings();
  const savedKey = typeof settings.geminiApiKey === "string" ? settings.geminiApiKey.trim() : "";
  if (savedKey && savedKey !== "MY_GEMINI_API_KEY") {
    return { apiKey: savedKey, source: "settings" };
  }

  const envKey = process.env.GEMINI_API_KEY?.trim() || "";
  if (envKey && envKey !== "MY_GEMINI_API_KEY") {
    return { apiKey: envKey, source: "env" };
  }

  return { apiKey: null, source: null };
}

function isValidSnapshotData(data: unknown): data is SnapshotRecord["data"] {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  if (!Array.isArray(d.classGroups) || !Array.isArray(d.divisions) || !Array.isArray(d.subjects)) {
    return false;
  }
  if (!d.scheduleConfigs || typeof d.scheduleConfigs !== "object" || Array.isArray(d.scheduleConfigs)) {
    return false;
  }
  if (!d.timetables || typeof d.timetables !== "object" || Array.isArray(d.timetables)) {
    return false;
  }
  if (d.institution !== null && (typeof d.institution !== "object" || Array.isArray(d.institution))) {
    return false;
  }
  return true;
}

/**
 * Normalizes academic timetable HH:mm strings (converts 12h afternoon hours 01:xx–06:xx to 13:xx–18:xx).
 */
function normalizeAcademicTime(raw: unknown, fallback = "09:00"): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim().toUpperCase();
  const match = trimmed.match(/^(\d{1,2})\s*[:.]\s*(\d{2})\s*(AM|PM)?$/);
  if (!match) return fallback;

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3];

  if (!Number.isFinite(hour) || !Number.isFinite(minute) || minute < 0 || minute > 59) {
    return fallback;
  }

  if (meridiem === "PM" && hour < 12) {
    hour += 12;
  } else if (meridiem === "AM" && hour === 12) {
    hour = 0;
  } else if (!meridiem && hour >= 1 && hour <= 6) {
    // Academic sessions between 01:00 and 06:59 without AM/PM are afternoon hours
    hour += 12;
  }

  if (hour < 0 || hour > 23) return fallback;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function sanitizeExtractedPayload(raw: Record<string, unknown>) {
  const institutionName =
    typeof raw.institutionName === "string" && raw.institutionName.trim()
      ? raw.institutionName.trim().slice(0, 120)
      : "Imported Institution";

  const institutionType = raw.institutionType === "School" ? "School" : "College";

  const classGroupName =
    typeof raw.classGroupName === "string" && raw.classGroupName.trim()
      ? raw.classGroupName.trim().slice(0, 80)
      : "Class 1";

  const divisionName =
    typeof raw.divisionName === "string" && raw.divisionName.trim()
      ? raw.divisionName.trim().slice(0, 40)
      : "A";

  const rawDays = Array.isArray(raw.workingDays) ? raw.workingDays : [1, 2, 3, 4, 5];
  const workingDays = Array.from(
    new Set(
      rawDays
        .map((d) => Number(d))
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    )
  ).sort((a, b) => a - b);

  const safeWorkingDays = workingDays.length > 0 ? workingDays : [1, 2, 3, 4, 5];
  const startTime = normalizeAcademicTime(raw.startTime, "09:00");
  const endTime = normalizeAcademicTime(raw.endTime, "16:00");
  const slotDurationRaw = Number(raw.slotDurationMinutes);
  const slotDurationMinutes =
    Number.isFinite(slotDurationRaw) && slotDurationRaw >= 15 && slotDurationRaw <= 180
      ? Math.round(slotDurationRaw)
      : 60;

  const breaks = Array.isArray(raw.breaks)
    ? raw.breaks
        .filter((b): b is Record<string, unknown> => !!b && typeof b === "object")
        .map((b, idx) => ({
          name:
            typeof b.name === "string" && b.name.trim()
              ? b.name.trim().slice(0, 40)
              : `Recess ${idx + 1}`,
          startTime: normalizeAcademicTime(b.startTime, "11:00"),
          durationMinutes: Math.max(
            5,
            Math.min(180, Math.round(Number(b.durationMinutes) || 15))
          ),
        }))
    : [];

  const subjects = Array.isArray(raw.subjects)
    ? raw.subjects
        .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
        .map((s) => {
          const name = typeof s.name === "string" ? s.name.trim() : "";
          const shortName = typeof s.shortName === "string" ? s.shortName.trim() : "";
          if (!name && !shortName) return null;
          return {
            name: (name || shortName).slice(0, 120),
            shortName: shortName ? shortName.slice(0, 30) : undefined,
            subjectCode:
              typeof s.subjectCode === "string" && s.subjectCode.trim()
                ? s.subjectCode.trim().slice(0, 32)
                : undefined,
            teacher:
              typeof s.teacher === "string" && s.teacher.trim()
                ? s.teacher.trim().slice(0, 100)
                : undefined,
            teacherShortName:
              typeof s.teacherShortName === "string" && s.teacherShortName.trim()
                ? s.teacherShortName.trim().slice(0, 30)
                : undefined,
            classroom:
              typeof s.classroom === "string" && s.classroom.trim()
                ? s.classroom.trim().slice(0, 40)
                : undefined,
            frequencyPerWeek: Math.max(
              1,
              Math.min(20, Math.round(Number(s.frequencyPerWeek) || 1))
            ),
            isLab: Boolean(s.isLab),
            isSplitBatch: Boolean(s.isSplitBatch),
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
    : [];

  const scheduleSlots = Array.isArray(raw.scheduleSlots)
    ? raw.scheduleSlots
        .filter((slot): slot is Record<string, unknown> => !!slot && typeof slot === "object")
        .map((slot) => {
          const dayOfWeek = Number(slot.dayOfWeek);
          if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) return null;
          const entries = Array.isArray(slot.entries)
            ? slot.entries
                .filter((e): e is Record<string, unknown> => !!e && typeof e === "object")
                .map((e) => ({
                  subjectKey:
                    typeof e.subjectKey === "string" ? e.subjectKey.trim().slice(0, 120) : "",
                  isLabSecondHalf: Boolean(e.isLabSecondHalf),
                }))
                .filter((e) => e.subjectKey.length > 0)
            : [];

          return {
            dayOfWeek,
            startTime: normalizeAcademicTime(slot.startTime, startTime),
            endTime: normalizeAcademicTime(slot.endTime, endTime),
            isBreak: Boolean(slot.isBreak),
            breakName:
              typeof slot.breakName === "string" && slot.breakName.trim()
                ? slot.breakName.trim().slice(0, 40)
                : undefined,
            isLabSecondHalf: Boolean(slot.isLabSecondHalf),
            entries,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
    : [];

  return {
    institutionName,
    institutionType,
    classGroupName,
    divisionName,
    workingDays: safeWorkingDays,
    startTime,
    endTime,
    slotDurationMinutes,
    breaks,
    subjects,
    scheduleSlots,
  };
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Larger body parser scoped strictly to the image extraction route
  app.post(
    "/api/extract-timetable-image",
    express.json({ limit: "14mb" }),
    async (req, res) => {
      try {
        const { apiKey } = await resolveGeminiApiKey();
        if (!apiKey) {
          return res.status(503).json({
            error:
              "Gemini API key is not configured. Open Settings in the top bar to add your Gemini API key and try again.",
          });
        }

        const { imageBase64, mimeType } = req.body || {};
        if (typeof imageBase64 !== "string" || typeof mimeType !== "string") {
          return res.status(400).json({ error: "Missing image data or MIME type." });
        }

        const normalizedMime =
          mimeType.trim().toLowerCase() === "image/jpg"
            ? "image/jpeg"
            : mimeType.trim().toLowerCase();

        if (!ALLOWED_IMAGE_MIME_TYPES.has(normalizedMime)) {
          return res.status(400).json({
            error: "Unsupported image format. Please upload a PNG, JPEG, WebP, or GIF image.",
          });
        }

        const strippedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "").trim();
        if (!strippedBase64 || !/^[A-Za-z0-9+/=]+$/.test(strippedBase64)) {
          return res.status(400).json({ error: "Invalid base64 image payload." });
        }

        const decodedBytes = Buffer.byteLength(strippedBase64, "base64");
        if (decodedBytes < 32 || decodedBytes > MAX_IMAGE_BYTES) {
          return res.status(400).json({
            error: "Image size must be between 32 bytes and 10 MB.",
          });
        }

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { "User-Agent": "aistudio-build" } },
        });

        const extractionPrompt = `Analyze this school or college timetable image carefully and extract all structured scheduling data.

Rules for accurate extraction:
1. Header details: Extract institutionName (college/school name), institutionType ("School" or "College"), classGroupName (e.g. "Sem VII - IV IT" or "Std 10"), and divisionName (e.g. "D2" or "A").
2. Time slots & breaks:
   - Convert ALL times to strict 24-hour HH:mm format (for example, "12:15-01:15" becomes "12:15" to "13:15", "02:00-03:00" becomes "14:00" to "15:00", "03:00-04:00" becomes "15:00" to "16:00").
   - Set startTime to the earliest period start time and endTime to the latest period end time.
   - Set slotDurationMinutes to the standard single lecture period duration in minutes (e.g. 45 or 60).
   - Extract any RECESS / LUNCH / BREAK columns or rows into breaks[] with startTime (HH:mm) and durationMinutes.
   - workingDays uses integers: 0=Sunday, 1=Monday, 2=Tuesday, 3=Wednesday, 4=Thursday, 5=Friday, 6=Saturday.
3. Legend & Subjects:
   - Look at any bottom or side legend tables (Subjects & Faculties) to resolve short codes into full subject names, subject codes, and full faculty names!
   - If a subject appears in the grid BOTH as single-period lectures AND as 2-period continuous lab blocks (for example, DSYS single lectures plus a 2-slot DSYS lab batch), create a separate subject entry for the lab (e.g. shortName "DSYS Lab", name "Distributed Systems Lab", isLab: true) so theory and lab counts stay clean.
   - If a cell spans 2 consecutive periods (such as a 2-hour lab or a 2-period project block), set isLab: true for that subject, count each 2-period block as 1 frequencyPerWeek, and in scheduleSlots mark the second period with isLabSecondHalf: true.
   - If multiple batches or electives share the same time slot (e.g. "ATCD (VC, AK) A / DSYS (AC, TG) B" or "AUX / ST"), set isSplitBatch: true on those subjects and include both entries in that slot's entries[] array.
   - Match each scheduleSlots[].entries[].subjectKey exactly to one of the subjects[].shortName (or subjects[].name if shortName is empty).
   - Skip "Free" or "Free Hour" cells (leave entries: [] for free slots).`;

        const response = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: strippedBase64,
              },
            },
            extractionPrompt,
          ],
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                institutionName: { type: Type.STRING },
                institutionType: { type: Type.STRING, enum: ["School", "College"] },
                classGroupName: { type: Type.STRING },
                divisionName: { type: Type.STRING },
                workingDays: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                },
                startTime: { type: Type.STRING },
                endTime: { type: Type.STRING },
                slotDurationMinutes: { type: Type.INTEGER },
                breaks: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      startTime: { type: Type.STRING },
                      durationMinutes: { type: Type.INTEGER },
                    },
                    required: ["name", "startTime", "durationMinutes"],
                  },
                },
                subjects: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      shortName: { type: Type.STRING },
                      subjectCode: { type: Type.STRING },
                      teacher: { type: Type.STRING },
                      teacherShortName: { type: Type.STRING },
                      classroom: { type: Type.STRING },
                      frequencyPerWeek: { type: Type.INTEGER },
                      isLab: { type: Type.BOOLEAN },
                      isSplitBatch: { type: Type.BOOLEAN },
                    },
                    required: ["name", "frequencyPerWeek", "isLab", "isSplitBatch"],
                  },
                },
                scheduleSlots: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      dayOfWeek: { type: Type.INTEGER },
                      startTime: { type: Type.STRING },
                      endTime: { type: Type.STRING },
                      isBreak: { type: Type.BOOLEAN },
                      breakName: { type: Type.STRING },
                      isLabSecondHalf: { type: Type.BOOLEAN },
                      entries: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            subjectKey: { type: Type.STRING },
                            isLabSecondHalf: { type: Type.BOOLEAN },
                          },
                          required: ["subjectKey"],
                        },
                      },
                    },
                    required: ["dayOfWeek", "startTime", "endTime", "isBreak", "entries"],
                  },
                },
              },
              required: [
                "institutionName",
                "institutionType",
                "classGroupName",
                "divisionName",
                "workingDays",
                "startTime",
                "endTime",
                "slotDurationMinutes",
                "breaks",
                "subjects",
                "scheduleSlots",
              ],
            },
          },
        });

        const rawText = response.text;
        if (!rawText) {
          return res.status(502).json({
            error: "Gemini did not return structured timetable data for this image.",
          });
        }

        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(rawText);
        } catch {
          return res.status(502).json({
            error: "Could not parse extracted timetable JSON from Gemini response.",
          });
        }

        const sanitized = sanitizeExtractedPayload(parsed);
        return res.json({ extracted: sanitized });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        const status = (err as { status?: number })?.status;
        if (status === 401 || status === 403 || /API_KEY|permission|unauthenticated/i.test(message)) {
          return res.status(403).json({
            error:
              "Gemini API rejected the configured key. Please verify your Gemini API key in Settings.",
          });
        }
        if (status === 429 || /quota|rate/i.test(message)) {
          return res.status(429).json({
            error: "Gemini rate limit reached. Please wait a moment and try again.",
          });
        }
        console.error("Timetable image extraction failed:", message);
        return res.status(500).json({
          error: "Failed to extract timetable data from image. Please try a clearer image.",
        });
      }
    }
  );

  app.use(express.json({ limit: "2mb" }));

  // Read app settings (returns masked Gemini API key status)
  app.get("/api/settings", async (_req, res) => {
    try {
      const { apiKey, source } = await resolveGeminiApiKey();
      res.json({
        hasGeminiApiKey: Boolean(apiKey),
        maskedKey: apiKey ? maskApiKey(apiKey) : null,
        source,
      });
    } catch {
      res.status(500).json({ error: "Failed to load settings." });
    }
  });

  // Save Gemini API key into local server settings
  app.post("/api/settings", async (req, res) => {
    try {
      const rawKey = req.body?.geminiApiKey;
      if (typeof rawKey !== "string") {
        return res.status(400).json({ error: "Invalid API key format." });
      }
      const trimmed = rawKey.trim();
      if (!trimmed || trimmed.length < 10 || /\s/.test(trimmed)) {
        return res.status(400).json({
          error: "Please enter a valid Gemini API key (no spaces, at least 10 characters).",
        });
      }

      const current = await readSettings();
      await writeSettings({ ...current, geminiApiKey: trimmed });

      res.json({
        ok: true,
        hasGeminiApiKey: true,
        maskedKey: maskApiKey(trimmed),
        source: "settings",
      });
    } catch {
      res.status(500).json({ error: "Failed to save Gemini API key." });
    }
  });

  // Remove saved Gemini API key from local server settings
  app.delete("/api/settings/gemini-key", async (_req, res) => {
    try {
      const current = await readSettings();
      delete current.geminiApiKey;
      await writeSettings(current);

      const { apiKey, source } = await resolveGeminiApiKey();
      res.json({
        ok: true,
        hasGeminiApiKey: Boolean(apiKey),
        maskedKey: apiKey ? maskApiKey(apiKey) : null,
        source,
      });
    } catch {
      res.status(500).json({ error: "Failed to remove Gemini API key." });
    }
  });

  // List saved project snapshots (summary metadata)
  app.get("/api/snapshots", async (_req, res) => {
    try {
      const snapshots = await readSnapshots();
      const summaries = snapshots
        .map((s) => ({
          id: s.id,
          name: s.name,
          updatedAt: s.updatedAt,
          institutionName: s.data.institution?.name || "Untitled Institution",
          institutionType: s.data.institution?.type || "School",
          divisionCount: Array.isArray(s.data.divisions) ? s.data.divisions.length : 0,
          subjectCount: Array.isArray(s.data.subjects) ? s.data.subjects.length : 0,
          timetableCount: Object.keys(s.data.timetables || {}).length,
          timetablePreset: s.data.timetablePreset || "executive-slate",
        }))
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

      res.json({ snapshots: summaries });
    } catch {
      res.status(500).json({ error: "Unable to list saved projects." });
    }
  });

  // Get a single snapshot by ID
  app.get("/api/snapshots/:id", async (req, res) => {
    try {
      const id = String(req.params.id || "");
      if (!SAFE_ID_REGEX.test(id)) {
        return res.status(400).json({ error: "Invalid project ID." });
      }
      const snapshots = await readSnapshots();
      const found = snapshots.find((s) => s.id === id);
      if (!found) {
        return res.status(404).json({ error: "Project snapshot not found." });
      }
      res.json({ snapshot: found });
    } catch {
      res.status(500).json({ error: "Unable to load project snapshot." });
    }
  });

  // Save (create or update) a named snapshot
  app.post("/api/snapshots", async (req, res) => {
    try {
      const { id, name, data } = req.body || {};
      if (typeof id !== "string" || !SAFE_ID_REGEX.test(id)) {
        return res.status(400).json({ error: "Invalid project ID format." });
      }
      if (typeof name !== "string" || name.trim().length < 1 || name.trim().length > 100) {
        return res.status(400).json({ error: "Project name must be between 1 and 100 characters." });
      }
      if (!isValidSnapshotData(data)) {
        return res.status(400).json({ error: "Invalid workspace data structure." });
      }

      const snapshots = await readSnapshots();
      const existingIdx = snapshots.findIndex((s) => s.id === id);

      if (existingIdx === -1 && snapshots.length >= MAX_SNAPSHOTS) {
        return res.status(400).json({ error: `Maximum limit of ${MAX_SNAPSHOTS} saved projects reached.` });
      }

      const record: SnapshotRecord = {
        id,
        name: name.trim(),
        updatedAt: new Date().toISOString(),
        data: {
          institution: data.institution,
          classGroups: data.classGroups,
          divisions: data.divisions,
          subjects: data.subjects,
          scheduleConfigs: data.scheduleConfigs,
          timetables: data.timetables,
          timetablePreset: typeof data.timetablePreset === "string" ? data.timetablePreset : "executive-slate",
        },
      };

      if (existingIdx >= 0) {
        snapshots[existingIdx] = record;
      } else {
        snapshots.push(record);
      }

      await writeSnapshots(snapshots);
      res.json({
        snapshot: {
          id: record.id,
          name: record.name,
          updatedAt: record.updatedAt,
          institutionName: record.data.institution?.name || "Untitled Institution",
          institutionType: record.data.institution?.type || "School",
          divisionCount: record.data.divisions.length,
          subjectCount: record.data.subjects.length,
          timetableCount: Object.keys(record.data.timetables).length,
          timetablePreset: record.data.timetablePreset,
        },
      });
    } catch {
      res.status(500).json({ error: "Failed to save project snapshot." });
    }
  });

  // Delete a saved snapshot
  app.delete("/api/snapshots/:id", async (req, res) => {
    try {
      const id = String(req.params.id || "");
      if (!SAFE_ID_REGEX.test(id)) {
        return res.status(400).json({ error: "Invalid project ID." });
      }
      const snapshots = await readSnapshots();
      const next = snapshots.filter((s) => s.id !== id);
      if (next.length === snapshots.length) {
        return res.status(404).json({ error: "Project snapshot not found." });
      }
      await writeSnapshots(next);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: "Failed to delete project snapshot." });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
