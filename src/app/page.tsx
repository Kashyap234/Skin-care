"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { useDropzone } from "react-dropzone";
import { motion, AnimatePresence } from "framer-motion";
import {
  UploadCloud, AlertCircle, CheckCircle2, Loader2,
  X, ScanFace, ShieldAlert, Activity, ChevronDown, ChevronUp
} from "lucide-react";

// ─── Types ──────────────────────────────────────────────────────────────────
interface Circle {
  x: number; // 0-1 normalized
  y: number; // 0-1 normalized
  r: number; // radius, 0-1 normalized (relative to image width)
}

interface IssueGroup {
  id: string;
  name: string;
  severity: "mild" | "moderate" | "severe";
  color: string;
  description: string;
  recommendations: string[];
  circles: Circle[];
}

interface AnalysisResult {
  overallSummary: string;
  overallScore: number;
  issueGroups: IssueGroup[];
}

// ─── Severity Badge ──────────────────────────────────────────────────────────
const SeverityBadge = ({ severity }: { severity: string }) => {
  const map: Record<string, string> = {
    mild: "bg-green-500/20 text-green-300 border-green-500/30",
    moderate: "bg-amber-500/20 text-amber-300 border-amber-500/30",
    severe: "bg-red-500/20 text-red-300 border-red-500/30",
  };
  return (
    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${map[severity] ?? map.mild}`}>
      {severity}
    </span>
  );
};

// ─── Score Gauge ─────────────────────────────────────────────────────────────
const ScoreGauge = ({ score }: { score: number }) => {
  const color = score >= 75 ? "#22c55e" : score >= 50 ? "#f59e0b" : "#ef4444";
  const circumference = 2 * Math.PI * 40;
  const progress = (score / 100) * circumference;
  return (
    <div className="relative flex items-center justify-center w-28 h-28 shrink-0">
      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90 absolute">
        <circle cx="50" cy="50" r="40" fill="none" stroke="#1e293b" strokeWidth="10" />
        <circle
          cx="50" cy="50" r="40" fill="none"
          stroke={color} strokeWidth="10"
          strokeDasharray={`${progress} ${circumference}`}
          strokeLinecap="round"
          style={{ transition: "stroke-dasharray 1s ease-in-out" }}
        />
      </svg>
      <div className="flex flex-col items-center z-10">
        <span className="text-2xl font-extrabold text-white">{score}</span>
        <span className="text-xs text-slate-400">/ 100</span>
      </div>
    </div>
  );
};

// ─── Issue Group Card ─────────────────────────────────────────────────────────
const IssueCard = ({ group, isActive, onHover }: {
  group: IssueGroup;
  isActive: boolean;
  onHover: (id: string | null) => void;
}) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={`rounded-2xl border transition-all duration-200 overflow-hidden cursor-pointer
        ${isActive ? "ring-2 scale-[1.01]" : "hover:scale-[1.005]"}`}
      style={{
        borderColor: isActive ? group.color : "rgba(255,255,255,0.07)",
        boxShadow: isActive ? `0 0 18px ${group.color}44` : undefined,
        background: "rgba(30,41,59,0.6)"
      }}
      onMouseEnter={() => onHover(group.id)}
      onMouseLeave={() => onHover(null)}
      onClick={() => setExpanded(!expanded)}
    >
      <div className="p-4 flex items-start gap-3">
        {/* Color dot + circle count */}
        <div className="flex flex-col items-center gap-1 shrink-0 mt-0.5">
          <div
            className="w-3.5 h-3.5 rounded-full"
            style={{ background: group.color, boxShadow: `0 0 8px ${group.color}` }}
          />
          <span
            className="text-xs font-bold rounded-full px-1.5 py-0.5"
            style={{ background: group.color + "33", color: group.color }}
          >
            {group.circles.length}
          </span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-semibold text-white text-sm">{group.name}</span>
            <SeverityBadge severity={group.severity} />
          </div>
          <p className="text-xs text-slate-400 mt-1 line-clamp-2">{group.description}</p>
        </div>

        <div className="shrink-0 text-slate-500 mt-0.5">
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </div>
      </div>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="border-t border-white/5 px-4 pb-4 pt-3"
          >
            <p className="text-xs text-slate-400 mb-3 leading-relaxed">{group.description}</p>
            <h4 className="text-xs font-semibold text-slate-300 mb-2 uppercase tracking-wider">Recommendations</h4>
            <ul className="space-y-1.5">
              {group.recommendations.map((rec, i) => (
                <li key={i} className="flex gap-2 text-xs text-slate-300">
                  <span style={{ color: group.color }} className="mt-0.5 shrink-0">•</span>
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

// ─── Main Component ──────────────────────────────────────────────────────────
export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgDisplayRef = useRef<HTMLImageElement>(null);

  // ── Draw circle markers on canvas ──────────────────────────────────────────
  const drawCircles = useCallback((groups: IssueGroup[], highlightId: string | null) => {
    const canvas = canvasRef.current;
    const imgEl = imgDisplayRef.current;
    if (!canvas || !imgEl) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Match canvas pixel dimensions exactly to the displayed image size
    const rect = imgEl.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const W = canvas.width;
    const H = canvas.height;

    groups.forEach((group) => {
      const dim = highlightId === null || highlightId === group.id ? 1 : 0.2;
      ctx.globalAlpha = dim;

      group.circles.forEach((circle) => {
        const cx = circle.x * W;
        const cy = circle.y * H;
        // Radius: normalized relative to image width
        const cr = Math.max(4, circle.r * W);

        const isHighlighted = highlightId === group.id;

        // Outer soft glow
        if (isHighlighted) {
          ctx.beginPath();
          ctx.arc(cx, cy, cr + 6, 0, Math.PI * 2);
          ctx.strokeStyle = group.color + "55";
          ctx.lineWidth = 3;
          ctx.stroke();
        }

        // Main circle ring (open, not filled)
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.strokeStyle = group.color;
        ctx.lineWidth = isHighlighted ? 2.5 : 1.8;
        ctx.stroke();

        // Small center dot
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(1.5, cr * 0.18), 0, Math.PI * 2);
        ctx.fillStyle = group.color;
        ctx.fill();
      });

      ctx.globalAlpha = 1;
    });
  }, []);

  // Re-draw whenever result or highlighted group changes
  useEffect(() => {
    if (result?.issueGroups) {
      // Small delay to ensure the image has rendered at its display size
      const timeout = setTimeout(() => {
        drawCircles(result.issueGroups, activeGroupId);
      }, 50);
      return () => clearTimeout(timeout);
    }
  }, [result, activeGroupId, drawCircles]);

  // Redraw on window resize (keeps canvas aligned)
  useEffect(() => {
    const handleResize = () => {
      if (result?.issueGroups) {
        drawCircles(result.issueGroups, activeGroupId);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [result, activeGroupId, drawCircles]);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    setError(null);
    if (acceptedFiles.length > 0) {
      const selected = acceptedFiles[0];
      setFile(selected);
      setPreviewUrl(URL.createObjectURL(selected));
      setResult(null);
      setActiveGroupId(null);
      const ctx = canvasRef.current?.getContext("2d");
      if (ctx && canvasRef.current) ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { "image/*": [] },
    maxFiles: 1,
  });

  const clearSelection = () => {
    setFile(null);
    setPreviewUrl(null);
    setResult(null);
    setError(null);
    setActiveGroupId(null);
  };

  const analyzeImage = async () => {
    if (!file) return;
    setIsAnalyzing(true);
    setError(null);
    setResult(null);
    setActiveGroupId(null);

    try {
      const formData = new FormData();
      formData.append("image", file);

      const response = await fetch("/api/analyze-skin", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to analyze image. Please try again.");
      }

      const data: AnalysisResult = await response.json();
      setResult(data);
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const totalSpots = result?.issueGroups.reduce((sum, g) => sum + g.circles.length, 0) ?? 0;

  return (
    <main className="min-h-screen p-4 md:p-8 flex flex-col items-center relative overflow-hidden selection:bg-indigo-500/30">
      {/* Ambient glow */}
      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] rounded-full bg-indigo-600/15 blur-[140px] pointer-events-none" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] rounded-full bg-blue-600/15 blur-[140px] pointer-events-none" />

      {/* ── Header ── */}
      <motion.div
        initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}
        className="w-full max-w-6xl text-center z-10 mb-10"
      >
        <div className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-sm font-medium mb-5">
          <ScanFace className="w-4 h-4" />
          <span>AI-Powered Facial Skin Analysis</span>
        </div>
        <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-indigo-300 via-white to-blue-300 mb-4">
          Aura Skin Care
        </h1>
        <p className="text-lg text-slate-400 max-w-2xl mx-auto font-light">
          Upload a clear face photo. Our AI pinpoints every individual skin issue — acne, blackheads, scars, pigmentation, and more — with precise circle markers.
        </p>
      </motion.div>

      {/* ── Main Grid ── */}
      <div className="w-full max-w-6xl z-10 grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">

        {/* ── LEFT: Upload + Annotated Image ── */}
        <motion.div
          initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6, delay: 0.2 }}
        >
          <div className="glass-panel p-6 rounded-3xl flex flex-col gap-4 transition-all hover:shadow-indigo-500/10 hover:shadow-2xl hover:border-indigo-500/30">
            <h2 className="text-xl font-semibold flex items-center gap-2 text-white/90">
              <UploadCloud className="w-5 h-5 text-indigo-400" />
              Upload Image
            </h2>

            {/* Dropzone */}
            {!previewUrl && (
              <div
                {...getRootProps()}
                className={`min-h-[320px] border-2 border-dashed rounded-2xl flex flex-col items-center justify-center p-8 text-center cursor-pointer transition-all duration-300
                  ${isDragActive ? "border-indigo-500 bg-indigo-500/10" : "border-slate-700 hover:border-indigo-400/50 hover:bg-slate-800/50"}`}
              >
                <input {...getInputProps()} />
                <UploadCloud className={`w-14 h-14 mb-4 transition-colors ${isDragActive ? "text-indigo-400" : "text-slate-500"}`} />
                <p className="text-lg font-medium text-slate-300 mb-1">{isDragActive ? "Drop your image here" : "Drag & drop a face photo"}</p>
                <p className="text-sm text-slate-500">or click to browse from your device</p>
                <p className="text-xs text-slate-600 mt-3">Supports JPG, PNG, WEBP</p>
              </div>
            )}

            {/* Image + Canvas overlay */}
            {previewUrl && (
              <div className="relative rounded-2xl overflow-hidden border border-slate-700 bg-slate-900">
                {/* The displayed image */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={imgDisplayRef}
                  src={previewUrl}
                  alt="Skin preview"
                  className="w-full h-auto block"
                  style={{ maxHeight: "520px", objectFit: "contain", display: "block" }}
                  onLoad={() => {
                    // Redraw after image has painted
                    if (result?.issueGroups) {
                      setTimeout(() => drawCircles(result.issueGroups, activeGroupId), 80);
                    }
                  }}
                />
                {/* Canvas absolutely overlaid — must match image exactly */}
                <canvas
                  ref={canvasRef}
                  className="absolute inset-0"
                  style={{ width: "100%", height: "100%", pointerEvents: "none" }}
                />
                {/* Clear button */}
                <button
                  onClick={clearSelection}
                  className="absolute top-3 right-3 z-10 p-2 bg-slate-900/70 hover:bg-red-500/80 text-white rounded-full backdrop-blur-sm transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Legend pills (shown after analysis) */}
            {result && result.issueGroups.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {result.issueGroups.map((g) => (
                  <div
                    key={g.id}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-white cursor-pointer transition-all"
                    style={{
                      background: activeGroupId === g.id ? g.color : g.color + "33",
                      border: `1px solid ${g.color}`,
                      transform: activeGroupId === g.id ? "scale(1.05)" : undefined,
                    }}
                    onMouseEnter={() => setActiveGroupId(g.id)}
                    onMouseLeave={() => setActiveGroupId(null)}
                  >
                    <span className="w-2 h-2 rounded-full bg-white" />
                    {g.name}
                    <span className="bg-white/20 rounded-full px-1.5 py-0.5 text-[10px]">{g.circles.length}</span>
                  </div>
                ))}
              </div>
            )}

            <button
              onClick={analyzeImage}
              disabled={!file || isAnalyzing}
              className={`w-full py-4 rounded-xl font-semibold text-lg flex items-center justify-center gap-2 transition-all duration-300 shadow-lg
                ${!file ? "bg-slate-800 text-slate-500 cursor-not-allowed shadow-none" :
                  isAnalyzing ? "bg-indigo-600/50 text-white/80 cursor-wait" :
                    "bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white shadow-indigo-500/25 hover:shadow-indigo-500/40 hover:-translate-y-1"}`}
            >
              {isAnalyzing ? (
                <><Loader2 className="w-5 h-5 animate-spin" />Scanning Skin...</>
              ) : (
                <><ScanFace className="w-5 h-5" />Analyze & Mark Issues</>
              )}
            </button>
          </div>
        </motion.div>

        {/* ── RIGHT: Results Panel ── */}
        <motion.div
          initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6, delay: 0.4 }}
        >
          <div className="glass-panel p-6 rounded-3xl flex flex-col gap-4 min-h-[200px] transition-all hover:shadow-blue-500/10 hover:shadow-2xl hover:border-blue-500/30">
            <h2 className="text-xl font-semibold flex items-center gap-2 text-white/90">
              <Activity className="w-5 h-5 text-blue-400" />
              Analysis Results
            </h2>

            {/* Empty */}
            {!result && !error && !isAnalyzing && (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-12 text-slate-500">
                <ScanFace className="w-12 h-12 mb-4 opacity-30" />
                <p className="text-sm">Upload a face photo and click <strong className="text-slate-400">Analyze &amp; Mark Issues</strong> to see individual spot markers on your image.</p>
              </div>
            )}

            {/* Error */}
            {error && (
              <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 flex gap-3 items-start">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <p className="text-sm">{error}</p>
              </div>
            )}

            {/* Loading */}
            {isAnalyzing && (
              <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
                <div className="relative w-20 h-20 mb-6">
                  <div className="absolute inset-0 rounded-full border-t-2 border-indigo-500 animate-spin" />
                  <div className="absolute inset-2 rounded-full border-r-2 border-blue-400 animate-spin" style={{ animationDuration: "0.8s" }} />
                  <div className="absolute inset-4 rounded-full border-b-2 border-cyan-300 animate-spin" style={{ animationDuration: "0.6s" }} />
                  <ScanFace className="absolute inset-0 m-auto w-6 h-6 text-white/40" />
                </div>
                <p className="text-indigo-300 animate-pulse font-medium">Scanning every pore...</p>
                <p className="text-xs text-slate-500 mt-2">Detecting and locating individual spots</p>
              </div>
            )}

            {/* Results */}
            <AnimatePresence>
              {result && !isAnalyzing && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-4">

                  {/* Score + Summary */}
                  <div className="p-4 rounded-2xl bg-slate-800/60 border border-white/5 flex items-center gap-5">
                    <ScoreGauge score={result.overallScore} />
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Skin Health Score</h3>
                      <p className="text-sm text-slate-300 leading-relaxed">{result.overallSummary}</p>
                    </div>
                  </div>

                  {/* Stats row */}
                  {result.issueGroups.length > 0 && (
                    <div className="flex items-center gap-4 text-sm text-slate-400 flex-wrap">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-indigo-400" />
                        <span><span className="text-white font-semibold">{result.issueGroups.length}</span> issue type{result.issueGroups.length !== 1 ? "s" : ""}</span>
                      </div>
                      <div className="w-px h-4 bg-slate-700" />
                      <span><span className="text-white font-semibold">{totalSpots}</span> spots marked</span>
                      <p className="text-xs text-slate-500 w-full">Hover a card to highlight those circles on the image</p>
                    </div>
                  )}

                  {/* Issue cards */}
                  <div className="flex flex-col gap-3 max-h-[480px] overflow-y-auto pr-1">
                    {result.issueGroups.length === 0 ? (
                      <div className="p-5 rounded-2xl bg-green-500/10 border border-green-500/20 flex gap-3 items-center text-green-300">
                        <CheckCircle2 className="w-5 h-5 shrink-0" />
                        <p className="text-sm font-medium">No visible skin issues detected — your skin looks healthy!</p>
                      </div>
                    ) : (
                      result.issueGroups.map((group) => (
                        <IssueCard
                          key={group.id}
                          group={group}
                          isActive={activeGroupId === group.id}
                          onHover={setActiveGroupId}
                        />
                      ))
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>

      {/* ── Medical Disclaimer ── */}
      <motion.div
        initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.6 }}
        className="w-full max-w-6xl mt-8 z-10"
      >
        <div className="p-5 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex gap-4 items-start">
          <ShieldAlert className="w-6 h-6 shrink-0 text-amber-500 mt-0.5" />
          <div>
            <h3 className="text-amber-500 font-semibold mb-1">Medical Disclaimer</h3>
            <p className="text-amber-200/70 text-sm leading-relaxed">
              This application uses artificial intelligence for educational and informational purposes only. The AI-generated annotations do <strong>not</strong> constitute medical advice, diagnosis, or treatment. Always consult a qualified dermatologist for skin concerns.
            </p>
          </div>
        </div>
      </motion.div>
    </main>
  );
}
