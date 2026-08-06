import { ArrowRight, ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { ContactForm } from "@/components/ContactForm";
import { Footer } from "@/components/Footer";
import { HeroTitle, ImageReveal, MotionReveal } from "@/components/MotionReveal";
import { ProductBuildDemo } from "@/components/ProductBuildDemo";
import { SiteHeader } from "@/components/SiteHeader";
import { copy, projects, type Locale } from "@/lib/site";

export function StudioHome({ locale }: { locale: Locale }) {
  const dictionary = copy[locale];
  const home = `/${locale}`;

  return (
    <div className="overflow-hidden bg-[#f4f1ea] text-[#0d0e12]">
      <SiteHeader locale={locale} />
      <main>
        <section id="studio" className="relative flex min-h-[88svh] items-end overflow-hidden bg-[#0d0e12] pb-10 pt-28 text-[#f4f1ea] sm:pb-14 sm:pt-32">
          <div className="editorial-container relative grid gap-10 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-8">
              <MotionReveal>
                <p className="eyebrow text-[#8e96ff]">{dictionary.hero.eyebrow}</p>
              </MotionReveal>
              <HeroTitle className="mt-5 max-w-4xl font-display text-[clamp(2.75rem,5.2vw,5.35rem)] font-medium leading-[0.94] tracking-[-0.062em] text-[#f4f1ea]">
                {dictionary.hero.title}
              </HeroTitle>
              <MotionReveal className="mt-7 grid max-w-3xl gap-7 sm:grid-cols-[1fr_auto] sm:items-end" delay={0.34}>
                <p className="max-w-xl text-base leading-relaxed text-white/62 sm:text-lg">{dictionary.hero.description}</p>
                <div className="flex flex-wrap items-center gap-4">
                  <Link href="#contact" className="inline-flex items-center gap-2 rounded-full bg-[#4c5cff] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#6875ff]">{dictionary.hero.primary}<ArrowUpRight size={16} aria-hidden="true" /></Link>
                  <Link href="#projects" className="group inline-flex items-center gap-2 text-sm font-bold text-[#f4f1ea] transition-colors hover:text-[#8e96ff]">{dictionary.hero.secondary}<ArrowRight size={16} className="transition-transform group-hover:translate-x-1" aria-hidden="true" /></Link>
                </div>
              </MotionReveal>
            </div>

            <MotionReveal className="flex flex-col justify-between gap-6 border-t border-white/15 pt-6 lg:col-span-4 lg:min-h-[22rem] lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0" delay={0.46} direction="right">
              <div>
                <p className="eyebrow text-[#8e96ff]">{dictionary.hero.audienceLabel}</p>
                <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/58">{dictionary.hero.audience}</p>
              </div>
              <ProductBuildDemo copy={dictionary.hero.demo} />
              <p className="text-[0.62rem] font-semibold uppercase leading-relaxed tracking-[0.12em] text-white/40">{dictionary.hero.note}</p>
            </MotionReveal>

            <div className="col-span-full mt-4 grid gap-px border-y border-white/15 bg-white/15 sm:grid-cols-4">
              {dictionary.services.items.slice(0, 4).map(([title]) => (
                <div key={title} className="bg-[#0d0e12] px-3 py-3 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-white/45 sm:px-4">{title}</div>
              ))}
            </div>
          </div>
        </section>

        <section id="expertise" className="bg-[#e7e3da] py-16 sm:py-20">
          <div className="editorial-container grid gap-10 lg:grid-cols-12">
            <MotionReveal className="lg:col-span-4">
              <p className="eyebrow text-black/45">{dictionary.services.eyebrow}</p>
              <h2 className="section-title mt-4 max-w-sm">{dictionary.services.title}</h2>
              <p className="mt-5 max-w-sm text-sm leading-relaxed text-black/55">{dictionary.services.description}</p>
            </MotionReveal>

            <div className="border-t border-black/20 lg:col-span-8">
              {dictionary.services.items.map(([title, description], index) => (
                <MotionReveal key={title} delay={index * 0.04}>
                  <div className="group grid gap-2 border-b border-black/20 py-5 transition-colors hover:text-[#4c5cff] sm:grid-cols-[0.75fr_1.15fr_auto] sm:items-center sm:gap-6">
                    <h3 className="font-display text-2xl font-medium tracking-[-0.045em]">{title}</h3>
                    <p className="max-w-lg text-sm leading-relaxed text-black/55 group-hover:text-black/65">{description}</p>
                    <ArrowRight size={18} className="hidden transition-transform group-hover:translate-x-1 sm:block" aria-hidden="true" />
                  </div>
                </MotionReveal>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-[#0d0e12] py-16 text-[#f4f1ea] sm:py-20">
          <div className="editorial-container">
            <MotionReveal className="grid gap-5 sm:grid-cols-2 sm:items-end">
              <div><p className="eyebrow text-[#8e96ff]">{dictionary.process.eyebrow}</p><h2 className="section-title mt-4 max-w-lg">{dictionary.process.title}</h2></div>
              <p className="max-w-lg text-sm leading-relaxed text-white/55 sm:justify-self-end">{dictionary.process.description}</p>
            </MotionReveal>
            <div className="relative mt-12 grid gap-7 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
              <div className="absolute left-0 right-0 top-1 hidden h-px bg-white/20 lg:block" aria-hidden="true" />
              {dictionary.process.steps.map(([title, description], index) => (
                <MotionReveal key={title} className="relative border-l border-white/20 pl-5 lg:border-l-0 lg:pl-0 lg:pt-7" delay={index * 0.08}>
                  <span className="absolute -left-[0.28rem] top-0 h-2 w-2 rounded-full bg-[#4c5cff] lg:left-0" aria-hidden="true" />
                  <h3 className="font-display text-2xl font-medium tracking-[-0.045em]">{title}</h3>
                  <p className="mt-2 max-w-xs text-sm leading-relaxed text-white/50">{description}</p>
                </MotionReveal>
              ))}
            </div>
          </div>
        </section>

        <section id="projects" className="bg-[#f4f1ea] py-16 sm:py-20">
          <div className="editorial-container">
            <MotionReveal className="grid gap-5 border-b border-black/20 pb-6 sm:grid-cols-[1fr_auto] sm:items-end">
              <div><p className="eyebrow text-black/45">{dictionary.projects.eyebrow}</p><h2 className="section-title mt-4 max-w-2xl">{dictionary.projects.title}</h2></div>
              <p className="max-w-sm text-sm leading-relaxed text-black/50">{dictionary.projects.description}</p>
            </MotionReveal>

            <div className="mt-10 space-y-14 sm:space-y-20">
              {projects.slice(0, 2).map((project, index) => (
                <article key={project.name} className="grid gap-6 lg:grid-cols-12 lg:items-center">
                  <ImageReveal className={`group project-media relative aspect-[16/10] overflow-hidden bg-[#d8d3c9] lg:col-span-7 ${index % 2 ? "lg:order-2 lg:col-start-6" : ""}`}>
                    <Image src={project.image} alt={`${dictionary.projects.preview}: ${project.name}`} fill sizes="(max-width: 1024px) 100vw, 60vw" className="object-cover transition-transform duration-700 group-hover:scale-[1.025]" priority={index === 0} />
                  </ImageReveal>
                  <MotionReveal className={`lg:col-span-4 ${index % 2 ? "lg:order-1" : "lg:col-start-9"}`} direction={index % 2 ? "left" : "right"}>
                    <p className="eyebrow text-black/40">{project.category[locale]}</p>
                    <div className="mt-3 flex items-start justify-between gap-5">
                      <h3 className="font-display text-[clamp(2rem,3vw,3.25rem)] font-medium leading-none tracking-[-0.06em]">{project.name}</h3>
                      <a href={project.href} target="_blank" rel="noreferrer" aria-label={`${dictionary.projects.visit}: ${project.name}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-black/25 transition-colors hover:border-[#4c5cff] hover:bg-[#4c5cff] hover:text-white"><ArrowUpRight size={16} aria-hidden="true" /></a>
                    </div>
                    <p className="mt-5 max-w-md text-sm leading-relaxed text-black/55">{project[locale]}</p>
                    <div className="mt-5 flex flex-wrap gap-2">{project.tags.map((tag) => <span key={tag} className="rounded-full bg-[#e7e3da] px-3 py-1 text-[0.65rem] font-bold uppercase tracking-[0.06em] text-black/55">{tag}</span>)}</div>
                  </MotionReveal>
                </article>
              ))}
            </div>

            <div className="mt-16 grid border-t border-black/20 pt-8 md:grid-cols-2">
              {projects.slice(2).map((project, index) => (
                <MotionReveal key={project.name} className={`${index === 0 ? "pb-10 md:border-r md:pb-0 md:pr-8" : "border-t border-black/20 pt-10 md:border-t-0 md:pl-8 md:pt-0"}`} delay={index * 0.08}>
                  <article>
                    <ImageReveal className="group project-media relative aspect-video overflow-hidden bg-[#d8d3c9]">
                      <Image src={project.image} alt={`${dictionary.projects.preview}: ${project.name}`} fill sizes="(max-width: 768px) 100vw, 50vw" className="object-cover transition-transform duration-700 group-hover:scale-[1.025]" />
                    </ImageReveal>
                    <div className="mt-5 flex items-start justify-between gap-5">
                      <div><p className="eyebrow text-black/40">{project.category[locale]}</p><h3 className="mt-2 font-display text-2xl font-medium tracking-[-0.05em]">{project.name}</h3></div>
                      <a href={project.href} target="_blank" rel="noreferrer" aria-label={`${dictionary.projects.visit}: ${project.name}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-black/25 transition-colors hover:border-[#4c5cff] hover:bg-[#4c5cff] hover:text-white"><ArrowUpRight size={16} aria-hidden="true" /></a>
                    </div>
                    <p className="mt-3 max-w-lg text-sm leading-relaxed text-black/55">{project[locale]}</p>
                  </article>
                </MotionReveal>
              ))}
            </div>
          </div>
        </section>

        <section className="border-y border-black/15 bg-[#e7e3da] py-16 sm:py-20">
          <MotionReveal className="editorial-container grid items-center gap-8 lg:grid-cols-12">
            <div className="relative h-44 w-44 overflow-hidden rounded-full border border-black/15 sm:h-64 sm:w-64 lg:col-span-3">
              <Image src="/founder-chris-loic.png" alt="Chris-Loic Kaya-Kaya, founder of kayaXstudio" fill sizes="(max-width: 640px) 176px, 256px" className="object-cover grayscale transition-all duration-700 hover:grayscale-0" />
            </div>
            <div className="max-w-3xl lg:col-span-6 lg:col-start-5">
              <p className="eyebrow text-black/45">{dictionary.founder.eyebrow}</p>
              <h2 className="section-title mt-4">{dictionary.founder.title}</h2>
              <p className="mt-5 max-w-xl text-sm leading-relaxed text-black/55">{dictionary.founder.description}</p>
              <Link href={`${home}/founder`} className="group mt-7 inline-flex items-center gap-2 text-sm font-bold underline decoration-black/25 underline-offset-8 transition-colors hover:text-[#4c5cff]">{dictionary.founder.cta}<ArrowRight size={16} className="transition-transform group-hover:translate-x-1" aria-hidden="true" /></Link>
            </div>
          </MotionReveal>
        </section>

        <section id="contact" className="bg-[#f4f1ea] py-16 sm:py-20">
          <div className="editorial-container grid gap-12 lg:grid-cols-12">
            <MotionReveal className="lg:col-span-4"><p className="eyebrow text-black/45">{dictionary.contact.eyebrow}</p><h2 className="section-title mt-4">{dictionary.contact.title}</h2><p className="mt-5 max-w-sm text-sm leading-relaxed text-black/50">{dictionary.contact.description}</p></MotionReveal>
            <MotionReveal className="border-t border-black/20 pt-7 lg:col-span-7 lg:col-start-6" delay={0.08} direction="right"><ContactForm locale={locale} /></MotionReveal>
          </div>
        </section>
      </main>
      <Footer locale={locale} />
    </div>
  );
}
