const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
// Windows' setting, or the Store's own "Animations: réduites" (html[data-motion="reduced"]).
const reduced = () => reducedMotion.matches || document.documentElement.dataset.motion === "reduced";
const ease = "cubic-bezier(.22, 1, .36, 1)";
let activeTransition;
let revision = 0;
const effects = new Set();

export function reveal(element, keyframes, duration) {
  if (reduced() || !element.animate) return;
  const effect = element.animate(keyframes, { duration, easing: ease });
  effects.add(effect);
  effect.finished.catch(() => {}).finally(() => effects.delete(effect));
  return effect;
}

export function changeScene(element, apply, direction, duration = 390) {
  const current = ++revision;
  activeTransition?.skipTransition();
  if (reduced() || document.hidden) {
    apply();
    return;
  }
  const offset = direction === "back" ? -46 : 46;
  const root = document.documentElement;
  root.style.setProperty("--scene-offset", `${offset}px`);
  root.style.setProperty("--scene-duration", `${duration}ms`);

  if (!document.startViewTransition) {
    apply();
    reveal(element, [{ opacity: .35, transform: `translateX(${offset}px)` }, { opacity: 1, transform: "none" }], duration);
    return;
  }

  const transition = document.startViewTransition(() => {
    if (current === revision) apply();
  });
  activeTransition = transition;
  root.dataset.sceneMoving = "";
  transition.ready.catch(() => {});
  transition.finished.catch(() => {}).finally(() => {
    if (activeTransition !== transition) return;
    activeTransition = undefined;
    delete root.dataset.sceneMoving;
  });
}

reducedMotion.addEventListener("change", () => {
  if (!reducedMotion.matches) return;
  activeTransition?.skipTransition();
  for (const effect of effects) effect.finish();
});
