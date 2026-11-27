"use client";

import { memo, useEffect, useState } from "react";
import {
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
  X
} from "lucide-react";
import type { PlanForgeTheme } from "@/lib/theme-context";
import type { AuthUser } from "./types";

interface AuthModalProps {
  open: boolean;
  theme?: PlanForgeTheme;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

export const AuthModal = memo(function AuthModal({
  open,
  theme = "night",
  onClose,
  onAuthenticated
}: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !loading) onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, loading, onClose]);

  if (!open) return null;

  const isDay = theme === "day";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload = mode === "login" ? { email, password } : { name, email, password };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Autentikasi gagal.");
        return;
      }
      onAuthenticated(data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
        isDay ? "bg-[#0f172a]/35" : "bg-black/74"
      }`}
      onClick={() => {
        if (!loading) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === "login" ? "Masuk akun PlanForge" : "Daftar akun PlanForge"}
        className={`relative w-full max-w-[440px] overflow-hidden rounded-[26px] border ${
          isDay
            ? "border-[#0f172a]/[0.10] bg-white shadow-[0_24px_70px_rgba(15,45,110,0.18)]"
            : "border-white/12 bg-[#0c0e14] shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_30px_90px_rgba(0,0,0,0.72)]"
        }`}
        style={{ contain: "layout style" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cloisten / Ferro Subtle Architectural Canopy Header (Zero Heavy Blur) */}
        <div
          className={`relative border-b px-6 pb-5 pt-6 ${
            isDay ? "border-[#0f172a]/[0.07]" : "border-white/[0.08]"
          }`}
          style={{
            background: isDay
              ? "radial-gradient(ellipse 85% 95% at 50% 0%, rgba(37,99,235,0.09) 0%, rgba(248,250,252,0.4) 60%, transparent 100%)"
              : "radial-gradient(ellipse 85% 95% at 50% 0%, rgba(255,255,255,0.075) 0%, rgba(148,163,184,0.025) 56%, transparent 100%)"
          }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className={`absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full border transition ${
              isDay
                ? "border-[#0f172a]/[0.08] bg-white text-[#64748b] hover:bg-[#f8fafc] hover:text-[#0f172a]"
                : "border-white/10 bg-white/[0.04] text-slate-400 hover:bg-white/10 hover:text-white"
            }`}
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border shadow-sm ${
                isDay
                  ? "border-[#2563eb]/20 bg-[#0f172a] text-white"
                  : "border-white/15 bg-white text-[#090b10]"
              }`}
            >
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <p
                className={`font-mono text-[10px] font-semibold uppercase tracking-[0.16em] ${
                  isDay ? "text-[#2563eb]" : "text-slate-400"
                }`}
              >
                AKUN &amp; SINKRONISASI SESI
              </p>
              <h2
                className={`font-display mt-0.5 text-[19px] font-bold tracking-[-0.02em] ${
                  isDay ? "text-[#0f172a]" : "text-white"
                }`}
              >
                {mode === "login" ? "Masuk ke PlanForge" : "Buat Akun Baru"}
              </h2>
            </div>
          </div>

          <p
            className={`mt-2.5 text-xs leading-relaxed ${
              isDay ? "text-[#475569]" : "text-slate-400"
            }`}
          >
            Simpan riwayat sesi proyek dan enkripsi API key BYOK (AES-256-GCM) di database server.
          </p>
        </div>

        <div className="px-6 pb-6 pt-5">
          {/* Segmented Mode Pill Switch */}
          <div
            className={`mb-5 grid grid-cols-2 gap-1 rounded-full border p-1 ${
              isDay
                ? "border-[#0f172a]/[0.09] bg-[#f1f5f9]"
                : "border-white/10 bg-white/[0.04]"
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`rounded-full py-1.5 text-xs font-semibold transition ${
                mode === "login"
                  ? isDay
                    ? "bg-[#0f172a] text-white shadow-sm"
                    : "bg-white text-[#090b10] shadow-sm"
                  : isDay
                    ? "text-[#475569] hover:text-[#0f172a]"
                    : "text-slate-400 hover:text-white"
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`rounded-full py-1.5 text-xs font-semibold transition ${
                mode === "register"
                  ? isDay
                    ? "bg-[#0f172a] text-white shadow-sm"
                    : "bg-white text-[#090b10] shadow-sm"
                  : isDay
                    ? "text-[#475569] hover:text-[#0f172a]"
                    : "text-slate-400 hover:text-white"
              }`}
            >
              Daftar Baru
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "register" && (
              <label className="block">
                <span
                  className={`mb-1.5 block font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] ${
                    isDay ? "text-[#475569]" : "text-slate-400"
                  }`}
                >
                  Nama tampilan
                </span>
                <div className="relative">
                  <UserIcon
                    className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${
                      isDay ? "text-[#64748b]" : "text-slate-500"
                    }`}
                  />
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nama kamu"
                    className={`h-10 w-full rounded-xl border pl-10 pr-3 text-sm outline-none transition ${
                      isDay
                        ? "border-[#0f172a]/[0.11] bg-[#f8fafc] text-[#0f172a] placeholder-[#94a3b8] focus:border-[#2563eb] focus:bg-white"
                        : "border-white/12 bg-[#080a0f] text-white placeholder-slate-500 focus:border-white/30"
                    }`}
                  />
                </div>
              </label>
            )}

            <label className="block">
              <span
                className={`mb-1.5 block font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] ${
                  isDay ? "text-[#475569]" : "text-slate-400"
                }`}
              >
                Email
              </span>
              <div className="relative">
                <Mail
                  className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${
                    isDay ? "text-[#64748b]" : "text-slate-500"
                  }`}
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@domain.com"
                  className={`h-10 w-full rounded-xl border pl-10 pr-3 text-sm outline-none transition ${
                    isDay
                      ? "border-[#0f172a]/[0.11] bg-[#f8fafc] text-[#0f172a] placeholder-[#94a3b8] focus:border-[#2563eb] focus:bg-white"
                      : "border-white/12 bg-[#080a0f] text-white placeholder-slate-500 focus:border-white/30"
                  }`}
                />
              </div>
            </label>

            <label className="block">
              <span
                className={`mb-1.5 block font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] ${
                  isDay ? "text-[#475569]" : "text-slate-400"
                }`}
              >
                Password
              </span>
              <div className="relative">
                <Lock
                  className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${
                    isDay ? "text-[#64748b]" : "text-slate-500"
                  }`}
                />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className={`h-10 w-full rounded-xl border pl-10 pr-10 text-sm outline-none transition ${
                    isDay
                      ? "border-[#0f172a]/[0.11] bg-[#f8fafc] text-[#0f172a] placeholder-[#94a3b8] focus:border-[#2563eb] focus:bg-white"
                      : "border-white/12 bg-[#080a0f] text-white placeholder-slate-500 focus:border-white/30"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                  className={`absolute right-2.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg transition ${
                    isDay
                      ? "text-[#64748b] hover:bg-[#e2e8f0]/60 hover:text-[#0f172a]"
                      : "text-slate-500 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </label>

            {error && (
              <p
                className={`rounded-xl border px-3 py-2 text-xs ${
                  isDay
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-rose-400/30 bg-rose-500/12 text-rose-300"
                }`}
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className={`mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-full text-xs font-semibold transition disabled:opacity-50 ${
                isDay
                  ? "bg-[#0f172a] text-white shadow-[0_8px_20px_rgba(15,23,42,0.18)] hover:bg-[#1e293b]"
                  : "bg-white text-[#090b10] shadow-[0_6px_22px_rgba(255,255,255,0.16)] hover:bg-slate-100"
              }`}
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{mode === "login" ? "Masuk ke Workspace" : "Buat Akun & Masuk"}</span>
            </button>
          </form>

          {/* Architectural Security Footer */}
          <div
            className={`mt-5 flex items-center justify-center gap-2 border-t pt-3.5 font-mono text-[10px] ${
              isDay
                ? "border-[#0f172a]/[0.07] text-[#64748b]"
                : "border-white/[0.07] text-slate-500"
            }`}
          >
            <ShieldCheck className={`h-3.5 w-3.5 ${isDay ? "text-emerald-600" : "text-emerald-400"}`} />
            <span>AES-256-GCM Vault · Scrypt Auth · Isolasi Sesi</span>
          </div>
        </div>
      </div>
    </div>
  );
});
