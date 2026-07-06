// Copyright (c) 2026 Tech Jarves — SPDX-License-Identifier: MIT (see LICENSE)
// LongCat Video (https://longcat.net/longcat-video) + Seedance cloud providers.

const https = require("https");
const http = require("http");
const { URL } = require("url");

const LONGCAT_SOURCE = "https://longcat.net/longcat-video";
const LONGCAT_REPLICATE_MODEL = process.env.LONGCAT_REPLICATE_MODEL || "lucataco/longcat-video";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function requestJson(url, options = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const transport = parsed.protocol === "https:" ? https : http;
    const payload = options.body ? Buffer.from(JSON.stringify(options.body), "utf8") : null;
    const req = transport.request({
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: options.method || (payload ? "POST" : "GET"),
      headers: {
        ...(options.headers || {}),
        ...(payload ? { "Content-Type": "application/json", "Content-Length": payload.length } : {}),
      },
      timeout: options.timeout || 300000,
    }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { body += chunk; });
      res.on("end", () => {
        try {
          const jsonBody = body ? JSON.parse(body) : {};
          if (res.statusCode < 200 || res.statusCode >= 300) {
            const message = jsonBody.detail || jsonBody.error || jsonBody.message || `HTTP ${res.statusCode}`;
            reject(new Error(typeof message === "string" ? message : JSON.stringify(message)));
            return;
          }
          resolve(jsonBody);
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("Request timed out")));
    if (payload) req.write(payload);
    req.end();
  });
}

function getReplicateToken() {
  return String(process.env.REPLICATE_API_TOKEN || process.env.REPLICATE_API_KEY || "").trim();
}

function getFalKey() {
  return String(process.env.FAL_KEY || process.env.FAL_API_KEY || "").trim();
}

function getVideoProviders() {
  const providers = [];
  if (getReplicateToken()) {
    providers.push({
      id: "longcat",
      name: "LongCat Video",
      source: LONGCAT_SOURCE,
      modes: ["text-to-video", "image-to-video"],
      model: LONGCAT_REPLICATE_MODEL,
      configured: true,
    });
  } else {
    providers.push({
      id: "longcat",
      name: "LongCat Video",
      source: LONGCAT_SOURCE,
      modes: ["text-to-video", "image-to-video"],
      model: LONGCAT_REPLICATE_MODEL,
      configured: false,
      reason: "Set REPLICATE_API_TOKEN in .env (Replicate hosts LongCat Video).",
    });
  }

  if (getFalKey()) {
    providers.push({
      id: "seedance",
      name: "Seedance 2.0",
      source: "https://seed.bytedance.com/en/seedance",
      modes: ["text-to-video", "image-to-video"],
      models: {
        "text-to-video": "bytedance/seedance-2.0/fast/text-to-video",
        "image-to-video": "bytedance/seedance-2.0/fast/image-to-video",
      },
      configured: true,
    });
  } else {
    providers.push({
      id: "seedance",
      name: "Seedance 2.0",
      source: "https://seed.bytedance.com/en/seedance",
      modes: ["text-to-video", "image-to-video"],
      configured: false,
      reason: "Set FAL_KEY in .env (fal.ai hosts Seedance 2.0).",
    });
  }

  return providers;
}

async function pollReplicatePrediction(predictionUrl, token, onProgress) {
  for (let attempt = 0; attempt < 600; attempt += 1) {
    const prediction = await requestJson(predictionUrl, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 60000,
    });
    const status = prediction.status || "unknown";
    const progress = status === "processing" ? 55 : status === "starting" ? 20 : status === "succeeded" ? 100 : 10;
    onProgress?.({ phase: `LongCat: ${status}`, progress, provider: "longcat", status });
    if (status === "succeeded") return prediction;
    if (status === "failed" || status === "canceled") {
      throw new Error(prediction.error || `LongCat generation ${status}`);
    }
    await sleep(2000);
  }
  throw new Error("LongCat generation timed out while polling Replicate.");
}

async function generateLongcatVideo(options = {}, onProgress) {
  const token = getReplicateToken();
  if (!token) throw new Error("REPLICATE_API_TOKEN is not configured.");

  const prompt = String(options.prompt || "").trim();
  if (!prompt) throw new Error("Prompt is required for video generation.");

  const input = {
    prompt,
    negative_prompt: String(options.negativePrompt || options.negative_prompt || "ugly, blurry, low quality, static, subtitles, watermark, distorted, artifacts"),
    seed: Number.isInteger(Number(options.seed)) ? Number(options.seed) : 42,
    num_frames: Math.max(33, Math.min(257, Number(options.numFrames || options.num_frames) || 93)),
    num_inference_steps: Math.max(1, Math.min(200, Number(options.steps || options.num_inference_steps) || 25)),
    guidance_scale: Math.max(1, Math.min(20, Number(options.guidanceScale || options.guidance_scale) || 7)),
    use_distill: options.useDistill !== false,
    use_refine: options.useRefine === true,
    resolution: String(options.resolution || "480p"),
    height: Math.max(256, Math.min(1280, Number(options.height) || 480)),
    width: Math.max(256, Math.min(1280, Number(options.width) || 832)),
  };

  if (options.imageUrl || options.image) {
    input.image = String(options.imageUrl || options.image);
  }

  onProgress?.({ phase: "Starting LongCat Video on Replicate...", progress: 5, provider: "longcat" });

  const prediction = await requestJson(`https://api.replicate.com/v1/models/${LONGCAT_REPLICATE_MODEL}/predictions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Prefer: "wait=60",
    },
    body: { input },
    timeout: 120000,
  });

  const finalPrediction = prediction.status === "succeeded"
    ? prediction
    : await pollReplicatePrediction(prediction.urls?.get || `https://api.replicate.com/v1/predictions/${prediction.id}`, token, onProgress);

  const output = finalPrediction.output;
  const videoUrl = typeof output === "string" ? output : output?.url || output?.video || "";
  if (!videoUrl) throw new Error("LongCat returned no video URL.");

  onProgress?.({ phase: "LongCat video ready", progress: 100, provider: "longcat", status: "succeeded" });
  return {
    provider: "longcat",
    mode: input.image ? "image-to-video" : "text-to-video",
    videoUrl,
    seed: input.seed,
    metadata: {
      model: LONGCAT_REPLICATE_MODEL,
      source: LONGCAT_SOURCE,
      num_frames: input.num_frames,
      resolution: input.resolution,
    },
  };
}

async function pollFalQueue(statusUrl, token, onProgress) {
  for (let attempt = 0; attempt < 600; attempt += 1) {
    const status = await requestJson(statusUrl, {
      headers: { Authorization: `Key ${token}` },
      timeout: 60000,
    });
    const state = status.status || "IN_QUEUE";
    const progress = state === "COMPLETED" ? 100 : state === "IN_PROGRESS" ? 60 : 15;
    onProgress?.({ phase: `Seedance: ${state}`, progress, provider: "seedance", status: state });
    if (state === "COMPLETED") {
      const resultUrl = status.response_url;
      if (!resultUrl) return status.response || status;
      return requestJson(resultUrl, {
        headers: { Authorization: `Key ${token}` },
        timeout: 120000,
      });
    }
    if (state === "FAILED") {
      throw new Error(status.error || "Seedance generation failed.");
    }
    await sleep(2000);
  }
  throw new Error("Seedance generation timed out while polling fal.ai queue.");
}

async function generateSeedanceVideo(options = {}, onProgress) {
  const token = getFalKey();
  if (!token) throw new Error("FAL_KEY is not configured.");

  const prompt = String(options.prompt || "").trim();
  if (!prompt) throw new Error("Prompt is required for video generation.");

  const mode = (options.imageUrl || options.image) ? "image-to-video" : "text-to-video";
  const modelId = mode === "image-to-video"
    ? "bytedance/seedance-2.0/fast/image-to-video"
    : "bytedance/seedance-2.0/fast/text-to-video";

  const input = {
    prompt,
    resolution: String(options.resolution || "720p"),
    duration: String(options.duration || "6"),
    aspect_ratio: String(options.aspectRatio || options.aspect_ratio || "16:9"),
    generate_audio: options.generateAudio !== false,
  };
  if (Number.isInteger(Number(options.seed))) input.seed = Number(options.seed);
  if (mode === "image-to-video") {
    input.image_url = String(options.imageUrl || options.image);
  }

  onProgress?.({ phase: "Starting Seedance on fal.ai...", progress: 5, provider: "seedance" });

  const queued = await requestJson(`https://queue.fal.run/${modelId}`, {
    method: "POST",
    headers: { Authorization: `Key ${token}` },
    body: input,
    timeout: 120000,
  });

  const result = queued.status === "COMPLETED"
    ? (queued.response || queued)
    : await pollFalQueue(queued.status_url || queued.response_url, token, onProgress);

  const videoUrl = result?.video?.url || result?.data?.video?.url || "";
  if (!videoUrl) throw new Error("Seedance returned no video URL.");

  onProgress?.({ phase: "Seedance video ready", progress: 100, provider: "seedance", status: "COMPLETED" });
  return {
    provider: "seedance",
    mode,
    videoUrl,
    seed: result.seed ?? input.seed ?? null,
    metadata: {
      model: modelId,
      resolution: input.resolution,
      duration: input.duration,
      aspect_ratio: input.aspect_ratio,
      generate_audio: input.generate_audio,
    },
  };
}

async function generateVideo(options = {}, onProgress) {
  const provider = String(options.provider || "longcat").toLowerCase();
  if (provider === "seedance") return generateSeedanceVideo(options, onProgress);
  if (provider === "longcat") return generateLongcatVideo(options, onProgress);
  throw new Error(`Unknown video provider: ${provider}`);
}

module.exports = {
  getVideoProviders,
  generateVideo,
  getReplicateToken,
  getFalKey,
};