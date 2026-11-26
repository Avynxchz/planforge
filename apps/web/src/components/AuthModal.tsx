"use client";

import { useState } from "react";
import { Loader2, Lock, Mail, User as UserIcon, X } from "lucide-react";
import type { AuthUser } from "./types";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === "login" ? "Masuk akun PlanForge" : "Daftar akun PlanForge"}
        className="glass-strong w-full max-w-md rounded-2xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent)]">
              Akun &amp; Sinkronisasi Sesi
            </p>
            <h2 className="mt-1 text-lg font-semibold text-white">
              {mode === "login" ? "Masuk ke PlanForge" : "Buat Akun Baru"}
            </h2>
            <p className="mt-1 text-xs text-[#a5a8b8]">
              Simpan riwayat sesi proyek dan enkripsi API key BYOK (AES-256-GCM) di database server.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#a5a8b8] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError("");
            }}
            className={`rounded-lg py-1.5 text-xs font-medium transition ${
              mode === "login" ? "bg-white/15 text-white" : "text-[#a5a8b8] hover:text-white"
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
            className={`rounded-lg py-1.5 text-xs font-medium transition ${
              mode === "register" ? "bg-white/15 text-white" : "text-[#a5a8b8] hover:text-white"
            }`}
          >
            Daftar Baru
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === "register" && (
            <label className="block">
              <span className="mb-1 block text-xs text-[#a5a8b8]">Nama tampilan</span>
              <div className="relative">
                <UserIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#6e7285]" />
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama kamu"
                  className="w-full rounded-xl border border-white/12 bg-[#0a0b11]/80 py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-white/30"
                />
              </div>
            </label>
          )}

          <label className="block">
            <span className="mb-1 block text-xs text-[#a5a8b8]">Email</span>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#6e7285]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@domain.com"
                className="w-full rounded-xl border border-white/12 bg-[#0a0b11]/80 py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-white/30"
              />
            </div>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs text-[#a5a8b8]">Password</span>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#6e7285]" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full rounded-xl border border-white/12 bg-[#0a0b11]/80 py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-white/30"
              />
            </div>
          </label>

          {error && (
            <p className="rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-xs font-semibold text-[#0e0f15] transition hover:bg-[#e3e6f2] disabled:opacity-50"
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{mode === "login" ? "Masuk ke Workspace" : "Buat Akun & Masuk"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
