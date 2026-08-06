import { ArrowRight, ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Footer } from "@/components/Footer";
import { HeroTitle, MotionReveal } from "@/components/MotionReveal";
import { SiteHeader } from "@/components/SiteHeader";
import { copy, type Locale } from "@/lib/site";

export function FounderPage({ locale }: { locale: Locale }) {
  const dictionary = copy[locale].founderPage;
  const home = `/${locale}`;

  return (
    <div className="min-h-screen overflow-hidden bg-[#f4f1ea] text-[#0d0e12]">
      <SiteHeader locale={locale} />
      <main className="pt-16">
        <section className="py-16 sm:py-24">
          <div className="editorial-container grid gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-8">
              <MotionReveal><p className="eyebrow text-black/45">{dictionary.eyebrow}</p></MotionReveal>
              <HeroTitle className="mt-5 max-w-4xl font-display text-[clamp(2.65rem,4.9vw,5rem)] font-medium leading-[0.96] tracking-[-0.06em]">{dictionary.title}</HeroTitle>
              <MotionReveal className="mt-7" delay={0.28}>
                <p className="max-w-2xl text-base leading-relaxed text-black/60 sm:text-lg">{dictionary.intro}</p>
                <div className="mt-7 flex gap-6 text-sm font-bold">
                  <a href="https://github.com/kayafamilly" target="_blank" rel="noreferrer" className="group inline-flex items-center gap-1.5 transition-colors hover:text-[#4c5cff]">GitHub<ArrowUpRight size={15} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" /></a>
                  <a href="https://www.linkedin.com/in/chris-lo%C3%AFc-kaya-Kaya-859233a9/" target="_blank" rel="noreferrer" className="group inline-flex items-center gap-1.5 transition-colors hover:text-[#4c5cff]">LinkedIn<ArrowUpRight size={15} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" /></a>
                </div>
              </MotionReveal>
            </div>

            <MotionReveal className="flex justify-center lg:col-span-4 lg:justify-end" delay={0.16} direction="right">
              <div className="relative h-44 w-44 overflow-hidden rounded-full border border-black/15 bg-[#e7e3da] sm:h-64 sm:w-64">
                <Image src="/founder-chris-loic.png" alt="Chris-Loic Kaya-Kaya, founder of kayaXstudio" fill priority sizes="(max-width: 640px) 176px, 256px" className="object-cover grayscale transition-all duration-700 hover:grayscale-0" />
              </div>
            </MotionReveal>
          </div>
        </section>

        <section className="bg-[#0d0e12] py-16 text-[#f4f1ea] sm:py-20">
          <div className="editorial-container grid gap-8 lg:grid-cols-12">
            <MotionReveal className="border-b border-white/20 pb-7 lg:col-span-4 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-8">
              <p className="eyebrow text-[#8e96ff]">{dictionary.approachLabel}</p>
              <h2 className="section-title mt-4 max-w-sm">{dictionary.storyTitle}</h2>
            </MotionReveal>
            <MotionReveal className="lg:col-span-7 lg:col-start-6" delay={0.08} direction="right">
              <p className="max-w-3xl text-lg leading-[1.75] text-white/67">{dictionary.story}</p>
              <div className="mt-10 h-px w-full bg-white/20"><div className="h-px w-1/3 bg-[#4c5cff]" /></div>
            </MotionReveal>
          </div>
        </section>

        <section className="bg-[#f4f1ea] py-16 sm:py-20">
          <div className="editorial-container">
            <MotionReveal className="border-b border-black/20 pb-6"><p className="eyebrow text-black/45">{dictionary.capabilitiesLabel}</p><h2 className="section-title mt-4">{dictionary.skillsTitle}</h2></MotionReveal>
            <ul className="grid gap-px border border-t-0 border-black/20 bg-black/20 sm:grid-cols-2 lg:grid-cols-3">
              {dictionary.skills.map((skill, index) => (
                <li key={skill} className="bg-[#f4f1ea]">
                  <MotionReveal className="group flex min-h-24 items-end justify-between gap-4 p-5 transition-colors hover:bg-[#e7e3da] hover:text-[#4c5cff]" delay={index * 0.05}>
                    <span className="max-w-[15rem] font-display text-xl font-medium leading-tight tracking-[-0.035em]">{skill}</span>
                    <ArrowRight size={16} className="mb-0.5 shrink-0 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                  </MotionReveal>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="bg-[#4c5cff] py-16 text-white sm:py-20">
          <MotionReveal className="editorial-container flex flex-col gap-7 sm:flex-row sm:items-end sm:justify-between">
            <div><p className="eyebrow text-white/65">kayaXstudio</p><h2 className="section-title mt-4 max-w-3xl">{dictionary.closingTitle}</h2></div>
            <Link href={`${home}#contact`} className="group inline-flex w-fit shrink-0 items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-[#4c5cff] transition-colors hover:bg-[#0d0e12] hover:text-white">{dictionary.contact}<ArrowRight size={16} className="transition-transform group-hover:translate-x-1" aria-hidden="true" /></Link>
          </MotionReveal>
        </section>
      </main>
      <Footer locale={locale} />
    </div>
  );
}
