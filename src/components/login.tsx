"use client";
import { useState, type FormEvent } from "react";
import { Button } from "./ui/button";
import { ArrowRight, LockKeyhole } from "lucide-react";
export default function Login({ setup }: { setup: boolean }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const f = new FormData(e.currentTarget);
    try {
      const r = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: setup ? "register" : "login",
          email: f.get("email"),
          password: f.get("password"),
        }),
      });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error);
      location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed.");
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <section className="login-card">
        <header className="brand">
          <img src="/brand/mark.svg" alt="" />
          Dayweave
        </header>
        <div className="login-landscape" aria-hidden="true" />
        <div className="login-body">
          <p className="eyebrow">
            <LockKeyhole size={13} /> Personal workspace
          </p>
          <h1>{setup ? "Create your workspace" : "Welcome back"}</h1>
          <p>
            {setup
              ? "Choose the email and password you’ll use to open your journal."
              : "Sign in to your plans, habits and reading notes."}
          </p>
          <form onSubmit={submit}>
            <label>
              Email address
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                minLength={setup ? 10 : 1}
                placeholder={setup ? "At least 10 characters" : undefined}
                autoComplete={setup ? "new-password" : "current-password"}
                required
              />
            </label>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <Button disabled={busy}>
              {busy ? "Opening…" : setup ? "Create workspace" : "Sign in"}
              <ArrowRight size={16} />
            </Button>
          </form>
        </div>
      </section>
    </main>
  );
}
