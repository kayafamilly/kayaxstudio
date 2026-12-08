import Image from "next/image";

const socialLinks = [
  { label: "YouTube", href: "https://www.youtube.com/@kayaxstudio", icon: "/social/youtube.svg", width: 23, height: 16 },
  { label: "Instagram", href: "https://www.instagram.com/kayaxstudio/", icon: "/social/instagram.svg", width: 17, height: 17 },
] as const;

export function StudioSocialLinks() {
  return socialLinks.map(({ label, href, icon, width, height }) => (
    <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-sm transition-colors hover:text-[#4c5cff] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#4c5cff]">
      <Image src={icon} width={width} height={height} alt="" unoptimized className="shrink-0" />
      <span>{label}</span>
    </a>
  ));
}
