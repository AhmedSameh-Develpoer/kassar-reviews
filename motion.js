// Page motion with GSAP + ScrollTrigger (vendor/): the hero builds itself on
// load, sections rise in as they scroll into view and play back out when you
// scroll up past them, numbers count up and the big name drifts slower than
// the page. Finished tweens hand the elements back to the CSS (clearProps).
(() => {
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !window.gsap || !window.ScrollTrigger) {
    root.classList.remove("anim");
    return;
  }
  gsap.registerPlugin(ScrollTrigger);
  gsap.defaults({ ease: "power3.out", duration: 0.9 });
  const reveal = (trigger, start = "top 82%") => ({ trigger, start, toggleActions: "play none none reverse" });

  // ---------- hero ----------
  const hero = gsap.timeline({ onStart: () => root.classList.remove("anim") });
  hero
    .from(".hero > .name", { yPercent: 40, scale: 0.82, autoAlpha: 0, duration: 1.2, ease: "expo.out" })
    .from(".hero .visual", { y: 140, autoAlpha: 0, duration: 1.1, ease: "expo.out" }, 0.25)
    .from(".bar > *", { y: -24, autoAlpha: 0, stagger: 0.08, duration: 0.6, clearProps: "transform" }, 0.35)
    .from(".hero .say > *", { y: 34, autoAlpha: 0, stagger: 0.1, duration: 0.8 }, 0.55)
    .from(".hero .stats3 > div", { y: 26, autoAlpha: 0, stagger: 0.1, duration: 0.7 }, 0.7)
    .from(".hero .side > a", { y: 20, autoAlpha: 0, stagger: 0.1, duration: 0.6, clearProps: "transform" }, 0.9)
    .from(".ticker", { yPercent: 120, autoAlpha: 0, duration: 0.8 }, 0.8);

  // The giant name drifts down slower than the page while the hero scrolls away.
  gsap.to(".hero > .name", {
    y: () => innerHeight * 0.18,
    ease: "none",
    scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true, invalidateOnRefresh: true },
  });

  // ---------- numbers count up from 0 ----------
  const countUp = (el, delay = 0) => {
    const m = el.textContent.trim().match(/^([\d.]+)(.*)$/);
    if (!m) return;
    const end = parseFloat(m[1]);
    const decimals = (m[1].split(".")[1] || "").length;
    const n = { v: 0 };
    gsap.to(n, {
      v: end,
      delay,
      duration: 1.6,
      ease: "power2.out",
      scrollTrigger: reveal(el, "top 90%"),
      onUpdate: () => { el.textContent = n.v.toFixed(decimals) + m[2]; },
    });
  };
  document.querySelectorAll(".hero .stats3 b").forEach((b, i) => countUp(b, 0.8 + i * 0.1));
  document.querySelectorAll(".stat b").forEach((b, i) => countUp(b, i * 0.12));

  // ---------- videos ----------
  gsap.from(".reels .head > *", { y: 40, autoAlpha: 0, stagger: 0.12, scrollTrigger: reveal(".reels") });
  gsap.from(".reels .filters button", { y: 20, autoAlpha: 0, stagger: 0.07, duration: 0.6, scrollTrigger: reveal(".reels .filters") });
  gsap.from("#yt-flow", { y: 90, scale: 0.92, autoAlpha: 0, duration: 1.1, ease: "expo.out", scrollTrigger: reveal("#yt-flow", "top 88%") });
  gsap.from(".reels .arrow", { scale: 0, duration: 0.6, ease: "back.out(2.5)", delay: 0.4, clearProps: "transform", scrollTrigger: reveal("#yt-flow", "top 88%") });
  gsap.from(".reels .ctrl, .reels .count", { y: 20, autoAlpha: 0, stagger: 0.1, scrollTrigger: reveal(".reels .ctrl", "top 95%") });

  // ---------- about (newspaper) ----------
  gsap.from(".about .mast", { clipPath: "inset(0 0 0 100%)", duration: 1.1, ease: "power2.inOut", scrollTrigger: reveal(".about") });
  gsap.from(".polaroid", { y: 80, rotation: 8, autoAlpha: 0, duration: 1.1, clearProps: "transform", scrollTrigger: reveal(".about .cols") });
  gsap.from(".stamp", { scale: 0, rotation: -120, duration: 0.8, ease: "back.out(2)", delay: 0.5, clearProps: "transform", scrollTrigger: reveal(".about .cols") });
  gsap.from(".about .cols > div:last-child > *", { x: 50, autoAlpha: 0, stagger: 0.12, scrollTrigger: reveal(".about .cols") });

  // ---------- numbers band ----------
  gsap.from(".band h2", { y: 50, autoAlpha: 0, scrollTrigger: reveal(".band") });
  gsap.from(".stat", { y: 40, autoAlpha: 0, stagger: 0.1, scrollTrigger: reveal(".stats") });
  // Background drift on wide screens only: phones pin the photo to the top.
  gsap.matchMedia().add("(min-width: 761px)", () => {
    gsap.fromTo(".band", { backgroundPositionY: "20%" }, {
      backgroundPositionY: "55%",
      ease: "none",
      scrollTrigger: { trigger: ".band", start: "top bottom", end: "bottom top", scrub: true },
    });
  });

  // ---------- reviews: clippings drop onto the wall ----------
  gsap.from(".clips h2", { y: 40, autoAlpha: 0, scrollTrigger: reveal(".clips") });
  gsap.from(".clip", {
    y: -120, rotation: (i) => [-14, 12, -10][i % 3], autoAlpha: 0,
    stagger: 0.15, duration: 1, ease: "bounce.out", clearProps: "transform",
    scrollTrigger: reveal(".clip-wall"),
  });

  // ---------- contact: phones fan open, tickets pop ----------
  gsap.from(".cta h2, .cta p", { y: 40, autoAlpha: 0, stagger: 0.12, scrollTrigger: reveal(".cta") });
  gsap.from(".ticket", { y: 30, scale: 0.8, autoAlpha: 0, stagger: 0.1, ease: "back.out(2)", scrollTrigger: reveal(".tickets") });
  gsap.from(".cta .links a", { y: 20, autoAlpha: 0, stagger: 0.07, duration: 0.6, scrollTrigger: reveal(".cta .links", "top 95%") });
  gsap.from(".fan .phone", { rotation: 0, y: 60, autoAlpha: 0, stagger: 0.08, duration: 1.1, ease: "expo.out", clearProps: "transform", scrollTrigger: reveal(".fan") });
  gsap.from(".fan .lbl", { scale: 0, duration: 0.6, ease: "back.out(2.5)", delay: 0.6, clearProps: "transform", scrollTrigger: reveal(".fan") });

  // Fonts change text heights; measure trigger points again once they're in.
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
})();
