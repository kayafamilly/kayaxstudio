const names = { vibetest: "TestMe", vibepdf: "AnythingFile", voiceme: "VoiceMe", oneforallvideo: "OneForAllVideo", vibecodingstudio: "VibeCodingStudio" };

export function desktopAccountApp(value: unknown) {
  return typeof value === "string" && Object.hasOwn(names, value) ? value as keyof typeof names : "";
}

export function desktopAccountQuery(app: string) {
  const query = new URLSearchParams({ from: "desktop-app" });
  const id = desktopAccountApp(app);
  if (id) query.set("app", id);
  return query.toString();
}

export function desktopAccountName(app: string) {
  const id = desktopAccountApp(app);
  return id ? names[id] : "kayaXstudio Desktop";
}
