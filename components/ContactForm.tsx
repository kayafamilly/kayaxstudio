"use client";

import { ArrowUpRight, CheckCircle2, LoaderCircle } from "lucide-react";
import { FormEvent, useState } from "react";
import Link from "next/link";
import { copy, type Locale } from "@/lib/site";

type Status = "idle" | "sending" | "success" | "error" | "rate_limited";

export function ContactForm({ locale }: { locale: Locale }) {
  const labels = copy[locale].contact;
  const services = copy[locale].formServices;
  const [status, setStatus] = useState<Status>("idle");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setStatus("sending");
    const form = new FormData(formElement);
    const body = Object.fromEntries(form.entries());
    try {
      const response = await fetch("/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (response.status === 429) {
        setStatus("rate_limited");
        return;
      }
      if (!response.ok) throw new Error("Contact request failed");
      formElement.reset();
      setStatus("success");
    } catch {
      setStatus("error");
    }
  }

  return (
    <form onSubmit={submit} aria-busy={status === "sending"} className="grid gap-6">
      <div className="grid gap-6 sm:grid-cols-2">
        <label className="field-label">{labels.name}<input name="name" required minLength={2} maxLength={80} autoComplete="name" className="field" /></label>
        <label className="field-label">{labels.email}<input name="email" required type="email" maxLength={254} autoComplete="email" className="field" /></label>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <label className="field-label">{labels.company}<input name="company" maxLength={100} autoComplete="organization" className="field" /></label>
        <label className="field-label">{labels.service}<select name="service" required defaultValue="" className="field"><option value="" disabled>{labels.servicePlaceholder}</option>{services.map((service) => <option key={service} value={service}>{service}</option>)}</select></label>
      </div>
      <label className="field-label">{labels.message}<textarea name="message" required minLength={20} maxLength={2000} rows={5} className="field resize-y" placeholder={labels.messagePlaceholder} /></label>
      <div className="hidden" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <div className="flex flex-col gap-4 border-t border-black/15 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-sm text-xs leading-relaxed text-black/50">{locale === "fr" ? "Kaya Studio utilise ces informations pour répondre à votre demande. La société est facultative. " : "Kaya Studio uses this information to answer your enquiry. Company is optional. "}<Link href={`/${locale}/privacy`} className="underline">{locale === "fr" ? "Vos données et vos droits" : "Your data and rights"}</Link>.</p>
        <button type="submit" disabled={status === "sending"} className="group inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#0d0e12] px-5 py-2.5 text-sm font-semibold text-[#f4f1ea] transition hover:bg-[#4c5cff] disabled:cursor-wait disabled:opacity-70">
          {status === "sending" ? <><LoaderCircle size={18} className="animate-spin" aria-hidden="true" />{labels.sending}</> : <>{labels.submit}<ArrowUpRight size={18} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" /></>}
        </button>
      </div>
      <p role="status" aria-live="polite" className={status === "success" ? "flex items-center gap-2 text-sm text-emerald-700" : status === "error" || status === "rate_limited" ? "text-sm text-red-700" : "sr-only"}>{status === "success" && <CheckCircle2 size={17} aria-hidden="true" />}{status === "success" ? labels.success : status === "rate_limited" ? labels.rateLimit : status === "error" ? labels.error : ""}</p>
    </form>
  );
}
