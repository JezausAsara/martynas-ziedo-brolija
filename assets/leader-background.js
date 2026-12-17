/* FANTASY RAMB2026 — current-leader basketball backdrop.
   Each participant's existing character illustration becomes a translucent
   hero-layer over the approved seven-player basketball artwork.  The 7
   player portraits are static repository assets, not generated at runtime. */
(function () {
  "use strict";
  const hero = document.getElementById("home");
  const basketball = hero?.querySelector(".hero-media");
  if (!hero || !basketball) return;

  const participants = Object.freeze({
    martynas: {name:"Martynas M.", image:"assets/rpg/martynas.webp", ambient:"rgba(255,138,36,.19)"},
    domantas: {name:"Domantas M.", image:"assets/rpg/domantas.webp", ambient:"rgba(233,107,51,.23)"},
    ignas:    {name:"Ignas R.",    image:"assets/rpg/ignas.webp",    ambient:"rgba(103,141,255,.21)"},
    rokas:    {name:"Rokas A.",    image:"assets/rpg/rokas.webp",    ambient:"rgba(240,122,53,.20)"},
    vytas:    {name:"Vytas K.",    image:"assets/rpg/vytas.webp",    ambient:"rgba(225,136,68,.22)"},
    tomas:    {name:"Tomas B.",    image:"assets/rpg/tomas.webp",    ambient:"rgba(210,94,105,.19)"},
    rycis:    {name:"Ryčis",       image:"assets/rpg/rycis.webp",    ambient:"rgba(154,178,129,.21)"}
  });

  // Keep the approved basketball scene in place beneath every background.
  const layer = document.createElement("div");
  layer.className = "hero-leader-layer";
  layer.setAttribute("aria-hidden", "true");
  const frames = [0,1].map(() => {
    const image = document.createElement("img");
    image.className = "hero-leader-picture";
    image.alt = "";
    image.decoding = "async";
    image.setAttribute("draggable", "false");
    layer.appendChild(image);
    return image;
  });
  basketball.insertAdjacentElement("afterend",layer);

  const params = new URLSearchParams(location.search);
  const forced = params.get("leaderPreview");
  const isPreview = forced != null && Object.hasOwn(participants, forced);
  if (isPreview) {
    const tag = document.createElement("span");
    tag.className = "hero-background-preview-label";
    tag.textContent = "TIK FONO PERŽIŪRA · " + participants[forced].name;
    hero.appendChild(tag);
  }

  let showing = -1;
  let current = null;
  let requested = null;
  let requestNo = 0;
  function showLeader(slug) {
    if (!Object.hasOwn(participants,slug)) return;
    if (slug === current || slug === requested) return;
    const person = participants[slug];
    const newIndex = showing === 0 ? 1 : 0;
    const next = frames[newIndex];
    const serial = ++requestNo;
    requested = slug;

    function finish(ok) {
      if (serial !== requestNo) return; // A newer leader superseded this load.
      requested = null;
      current = slug;
      hero.dataset.leader = slug;
      hero.style.setProperty("--hero-leader-ambient",person.ambient);
      if (ok) {
        next.classList.add("is-visible");
        if (showing >= 0 && showing !== newIndex) frames[showing].classList.remove("is-visible");
        showing = newIndex;
      } else {
        for(const image of frames) image.classList.remove("is-visible");
        showing = -1; // Fallback: the original seven-character basketball scene.
      }
    }

    next.onload = () => finish(true);
    next.onerror = () => finish(false);
    next.src = person.image;
    if (next.complete && next.naturalWidth) finish(true);
  }

  window.addEventListener("ramb:leader-change",event => {
    if (!isPreview) showLeader(event.detail?.slug);
  });
  showLeader(isPreview ? forced : hero.dataset.leader || "martynas");
})();