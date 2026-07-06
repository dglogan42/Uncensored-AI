import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Clapperboard,
  Film,
  ImagePlus,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  Trash2,
  Video,
} from "lucide-react";
import {
  deleteVideoOutput,
  generateVideo,
  getVideoOutputs,
  getVideoProgress,
  getVideoProviders,
} from "../services/api";

const ASPECT_RATIOS = ["16:9", "9:16", "1:1", "4:3", "21:9"];
const DURATIONS = ["4", "6", "8", "10", "12", "15"];

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

export default function VideoGenerator({ showAlert, showConfirm }) {
  const [providers, setProviders] = useState([]);
  const [provider, setProvider] = useState("longcat");
  const [prompt, setPrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("ugly, blurry, low quality, static, subtitles, watermark");
  const [resolution, setResolution] = useState("720p");
  const [duration, setDuration] = useState("6");
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [seed, setSeed] = useState(-1);
  const [numFrames, setNumFrames] = useState(93);
  const [imagePreview, setImagePreview] = useState("");
  const [outputs, setOutputs] = useState([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState({ phase: "", progress: 0 });
  const pollRef = useRef(null);

  const activeProvider = useMemo(
    () => providers.find((item) => item.id === provider) || providers[0] || null,
    [providers, provider]
  );
  const isSeedance = provider === "seedance";
  const isConfigured = Boolean(activeProvider?.configured);

  const refreshOutputs = useCallback(async () => {
    const data = await getVideoOutputs();
    setOutputs(data.outputs || []);
  }, []);

  const refreshProviders = useCallback(async () => {
    const data = await getVideoProviders();
    const nextProviders = data.providers || [];
    setProviders(nextProviders);
    const preferred = nextProviders.find((item) => item.configured)?.id || nextProviders[0]?.id || "longcat";
    setProvider((current) => (
      nextProviders.some((item) => item.id === current) ? current : preferred
    ));
  }, []);

  useEffect(() => {
    refreshProviders().catch(() => {});
    refreshOutputs().catch(() => {});
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [refreshProviders, refreshOutputs]);

  const pollProgress = useCallback(async () => {
    const state = await getVideoProgress();
    setProgress({ phase: state.phase || "", progress: Number(state.progress) || 0 });
    if (!state.active) {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      setIsGenerating(false);
      if (state.error) {
        await showAlert?.({ title: "Video Generation Failed", message: state.error, danger: true });
      } else if (state.output) {
        await refreshOutputs();
        await showAlert?.({
          title: "Video Ready",
          message: `${state.output.providerName || "Video"} saved to your local gallery.`,
        });
      }
    }
  }, [refreshOutputs, showAlert]);

  const handleImageSelect = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      setImagePreview(dataUrl);
    } catch (err) {
      await showAlert?.({ title: "Image Upload Failed", message: err.message || String(err), danger: true });
    }
  };

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      await showAlert?.({ title: "Prompt Required", message: "Describe the video you want to create.", danger: true });
      return;
    }
    if (!isConfigured) {
      await showAlert?.({
        title: "Provider Not Configured",
        message: activeProvider?.reason || "Add the required API key to .env and restart the studio.",
        danger: true,
      });
      return;
    }

    setIsGenerating(true);
    setProgress({ phase: "Starting...", progress: 1 });
    try {
      await generateVideo({
        provider,
        prompt: prompt.trim(),
        negativePrompt: isSeedance ? undefined : negativePrompt,
        resolution,
        duration: isSeedance ? duration : undefined,
        aspectRatio: isSeedance ? aspectRatio : undefined,
        seed: seed >= 0 ? seed : undefined,
        numFrames: isSeedance ? undefined : numFrames,
        image: imagePreview || undefined,
      });
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(() => {
        pollProgress().catch(() => {});
      }, 1500);
      await pollProgress();
    } catch (err) {
      setIsGenerating(false);
      await showAlert?.({ title: "Video Generation Failed", message: err.message || String(err), danger: true });
    }
  };

  const handleDeleteOutput = async (output) => {
    const confirmed = await showConfirm?.({
      title: "Delete Video?",
      message: `Remove "${output.displayName || output.filename}" from your local gallery?`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await deleteVideoOutput(output.filename);
      await refreshOutputs();
    } catch (err) {
      await showAlert?.({ title: "Delete Failed", message: err.message || String(err), danger: true });
    }
  };

  return (
    <div className="workspace-area">
      <div className="workspace-title-section">
        <h2 className="workspace-title">Video Generator</h2>
        <p className="workspace-subtitle">
          Create videos with LongCat Video and Seedance 2.0 cloud APIs. Outputs are saved locally in your gallery.
        </p>
      </div>

      <div className="generator-layout">
        <div>
          <div className="m3-card">
            <h3 className="m3-card-title">
              <Clapperboard size={18} style={{ color: "var(--md-sys-color-primary)" }} />
              Video Workspace
            </h3>

            <div className="m3-field-group">
              <div className="m3-text-field">
                <label className="m3-text-field-label">Provider</label>
                <div className="m3-segmented-button">
                  {providers.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`m3-segment-item ${provider === item.id ? "active" : ""} ${!item.configured ? "disabled" : ""}`}
                      onClick={() => setProvider(item.id)}
                      title={item.configured ? item.source : item.reason}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
                <span className="settings-option-desc">
                  {activeProvider?.configured
                    ? `${activeProvider.name} is ready. Source: ${activeProvider.source || "cloud API"}`
                    : activeProvider?.reason || "Configure API keys in .env"}
                </span>
              </div>

              <div className="m3-text-field">
                <label className="m3-text-field-label">Video Prompt</label>
                <textarea
                  className="m3-textarea"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Describe the scene, camera movement, lighting, and mood..."
                  disabled={isGenerating}
                  rows={4}
                />
              </div>

              {!isSeedance && (
                <div className="m3-text-field">
                  <label className="m3-text-field-label">Negative Prompt</label>
                  <textarea
                    className="m3-textarea"
                    value={negativePrompt}
                    onChange={(e) => setNegativePrompt(e.target.value)}
                    disabled={isGenerating}
                    rows={2}
                  />
                </div>
              )}

              <div className="m3-text-field">
                <label className="m3-text-field-label">Reference Image (Optional)</label>
                {imagePreview ? (
                  <div style={{ display: "flex", gap: "12px", alignItems: "center", padding: "12px", background: "var(--md-sys-color-surface-variant)", borderRadius: "12px" }}>
                    <img src={imagePreview} alt="Reference" style={{ width: "72px", height: "72px", objectFit: "cover", borderRadius: "8px" }} />
                    <div style={{ flex: 1, fontSize: "0.85rem" }}>Image-to-video mode enabled</div>
                    <button type="button" className="m3-btn m3-btn-error" onClick={() => setImagePreview("")} disabled={isGenerating}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                ) : (
                  <label className="import-box" style={{ margin: 0, padding: "16px", cursor: isGenerating ? "not-allowed" : "pointer" }}>
                    <input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: "none" }} onChange={handleImageSelect} disabled={isGenerating} />
                    <ImagePlus className="import-icon" />
                    <span style={{ fontWeight: 600 }}>Upload start frame</span>
                  </label>
                )}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div className="m3-text-field">
                  <label className="m3-text-field-label">Resolution</label>
                  <select className="m3-input" value={resolution} onChange={(e) => setResolution(e.target.value)} disabled={isGenerating}>
                    <option value="480p">480p</option>
                    <option value="720p">720p</option>
                  </select>
                </div>
                {isSeedance ? (
                  <div className="m3-text-field">
                    <label className="m3-text-field-label">Duration (sec)</label>
                    <select className="m3-input" value={duration} onChange={(e) => setDuration(e.target.value)} disabled={isGenerating}>
                      {DURATIONS.map((value) => (
                        <option key={value} value={value}>{value}s</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="m3-text-field">
                    <label className="m3-text-field-label">Frames</label>
                    <input
                      type="number"
                      className="m3-input"
                      min="33"
                      max="257"
                      value={numFrames}
                      onChange={(e) => setNumFrames(parseInt(e.target.value, 10) || 93)}
                      disabled={isGenerating}
                    />
                  </div>
                )}
              </div>

              {isSeedance && (
                <div className="m3-text-field">
                  <label className="m3-text-field-label">Aspect Ratio</label>
                  <div className="m3-segmented-button" style={{ flexWrap: "wrap" }}>
                    {ASPECT_RATIOS.map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        className={`m3-segment-item ${aspectRatio === ratio ? "active" : ""}`}
                        onClick={() => setAspectRatio(ratio)}
                        disabled={isGenerating}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="m3-text-field">
                <label className="m3-text-field-label">Seed</label>
                <input
                  type="number"
                  className="m3-input"
                  value={seed}
                  onChange={(e) => setSeed(parseInt(e.target.value, 10))}
                  placeholder="-1 for random"
                  disabled={isGenerating}
                />
              </div>

              <button
                type="button"
                className="m3-btn m3-btn-filled"
                onClick={handleGenerate}
                disabled={isGenerating || !isConfigured}
                style={{ width: "100%", marginTop: "8px" }}
              >
                {isGenerating ? <LoaderCircle className="progress-spinner" size={18} /> : <Sparkles size={18} />}
                <span>{isGenerating ? "Generating Video..." : "Generate Video"}</span>
              </button>

              {isGenerating && (
                <div style={{ marginTop: "12px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "6px" }}>
                    <span>{progress.phase || "Working..."}</span>
                    <span>{Math.round(progress.progress || 0)}%</span>
                  </div>
                  <div className="model-progress-bar">
                    <div className="model-progress-fill" style={{ width: `${Math.max(0, Math.min(100, progress.progress || 0))}%` }} />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div>
          <div className="m3-card">
            <h3 className="m3-card-title">
              <Film size={18} style={{ color: "var(--md-sys-color-secondary)" }} />
              Video Gallery
            </h3>
            {outputs.length === 0 ? (
              <p style={{ opacity: 0.8 }}>No videos generated yet. Completed clips are saved to `app/video-outputs/`.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                {outputs.map((output) => (
                  <div key={output.filename} style={{ border: "1px solid var(--md-sys-color-outline-variant)", borderRadius: "14px", padding: "12px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", marginBottom: "10px" }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700 }}>{output.providerName || output.provider}</div>
                        <div style={{ fontSize: "0.82rem", opacity: 0.85 }}>{output.displayName}</div>
                        <div style={{ fontSize: "0.75rem", opacity: 0.7, marginTop: "4px" }}>
                          {output.mode} • {output.size} • {new Date(output.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <button type="button" className="m3-btn m3-btn-tonal" onClick={() => handleDeleteOutput(output)}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                    {output.url && (
                      <video
                        controls
                        preload="metadata"
                        src={output.url}
                        style={{ width: "100%", borderRadius: "10px", background: "#000" }}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
            <button type="button" className="m3-btn m3-btn-outlined" onClick={() => refreshOutputs().catch(() => {})} style={{ marginTop: "12px" }}>
              <RefreshCw size={14} />
              <span>Refresh Gallery</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}