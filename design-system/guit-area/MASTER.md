# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Guit Area
**Generated:** 2026-11-30 14:18:17
**Category:** Music Streaming
**Design Dials:** Motion 3/10 (Subtle) | Density 6/10 (Standard)

---

## Ajustements Guit Area (prévalent sur la génération ci-dessous)

Généré par `ui-ux-pro-max --design-system "music audio player creative tool"`, puis ajusté au cadrage
(outil **pédagogique**, pas une page marketing). En cas de conflit, cette section fait foi.
Implémentation : `web/src/styles/tokens.css` (source unique de vérité, 3 couches primitive → sémantique → composant).

### Couleurs (rôles)
| Rôle | Sombre « studio » (défaut) | Clair |
|---|---|---|
| Fond | `#0F0F23` | `#F8FAFC` |
| Carte | `#1B1B30` | `#FFFFFF` |
| Texte | `#F8FAFC` | `#0F172A` |
| Secondaire | `#94A3B8` | `#475569` |
| Muted | `#27273B` | `#EEF2FF` |
| Bordure | `#312E81` (bordure de contrôle forte `#818CF8`) | `#C7D2FE` (forte `#4338CA`) |
| Primaire (sélection, marque) | `#4338CA` ; en texte `#A5B4FC` | `#4338CA` |
| **Action / lecture (seule couleur d'action)** | `#22C55E` sur texte `#0F172A` | `#15803D` sur texte blanc |
| Erreur | `#EF4444` ; en texte `#F87171` | `#DC2626` ; en texte `#B91C1C` |
| Focus | `#FFFFFF` | `#4338CA` |
| Incertitude (soulignement pointillé) | `#FBBF24` | `#B45309` |

Le « Primary #1E1B4B » généré est remplacé par `#4338CA` (lisible comme fond de sélection).
Contrastes vérifiés par test automatique (`web/src/styles/contrast.test.ts`) : texte ≥ 4,5:1, non-texte ≥ 3:1, deux thèmes.

Pistes (toujours icône Lucide + libellé, jamais la couleur seule) : voix violet (Mic), batterie orange (Drum),
basse bleu (AudioWaveform), guitare vert (Guitar), piano jaune (Piano), autres gris (AudioLines).

### Typographie (remplace Righteous/Poppins)
- UI : **Plus Jakarta Sans** — titres 32/24/20 px (600), texte 16 px (400, interligne 1,5).
- **JetBrains Mono** : tablatures, comptage rythmique, BPM, temps, pourcentages.
- **Righteous** : logo uniquement.
- Accord en cours ≥ 48 px (700) — 64 px dès 1440 px ; accord suivant 32 px.
- Polices auto-hébergées (@fontsource), aucun appel à Google Fonts.

### Mise en page
- Pas de « Feature-Rich Showcase » : l'accueil est un outil (dépôt de fichier + 3 étapes + morceaux récents).
- Apprentissage : un écran pour jouer **sans défilement dès 1280 px** ; points de rupture 375 / 768 / 1024 / 1440.
- Mobile (< 768 px) : panneaux en onglets (Accords, Rythme, Arpèges, Pistes), lecteur fixé en bas.
- Débutant masque les panneaux avancés (arpèges) ; un interrupteur permet de les afficher.

### Interaction et accessibilité (WCAG 2.2 AA)
- Cibles ≥ 44×44 px pour toute action de pratique ; chaque action a un raccourci
  (Espace, ←/→, ↑/↓ vitesse, L boucle A-B, 1-4 niveau, M métronome, +/− transposition, 0 début, ? aide).
- Focus visible partout ; aria-label sur tous les boutons-icônes ; région aria-live désactivable pour l'accord en cours.
- Animations 150-300 ms, toutes neutralisées par `prefers-reduced-motion`.
- Accord de confiance < 0,5 : soulignement pointillé, corrigeable d'un clic.
- Glisser-déposer toujours doublé d'un bouton « Choisir un fichier » (WCAG 2.5.7).

### Voix et textes (skill brand)
| Trait | On fait | On évite |
|---|---|---|
| Proche | tutoiement : « Dépose ton morceau » | vouvoiement, ton administratif |
| Encourageante | « Pas à pas : commence lentement, la vitesse viendra. » | culpabiliser (« Erreur utilisateur ») |
| Claire, sans jargon | « Place ton capodastre (la pince) sur la case 2. » | « Capo II, transposition diatonique » non expliqué |
| Honnête | « Ce fichier est protégé contre la copie (DRM) : on ne peut pas le lire. » | messages vagues (« Erreur 415 ») |

Erreurs : dire ce qui s'est passé + quoi faire ensuite, en une ou deux phrases. Textes : `web/src/i18n/fr.ts` (EN prêt dans `en.ts`).

### Logo (skill design)
Médiator indigo portant quatre barres croissantes vertes (égaliseur + 4 niveaux), mot-symbole Righteous.
Fichiers : `brand/logo-mark.svg`, `brand/logo-full.svg`, favicon `web/public/favicon.svg`. Icônes d'interface : Lucide uniquement.

---

## Global Rules

### Color Palette

| Role | Hex | CSS Variable |
|------|-----|--------------|
| Primary | `#1E1B4B` | `--color-primary` |
| On Primary | `#FFFFFF` | `--color-on-primary` |
| Secondary | `#4338CA` | `--color-secondary` |
| On Secondary | `#FFFFFF` | `--color-on-secondary` |
| Accent/CTA | `#22C55E` | `--color-accent` |
| On Accent/CTA | `#0F172A` | `--color-on-accent` |
| Background | `#0F0F23` | `--color-background` |
| Foreground | `#F8FAFC` | `--color-foreground` |
| Card | `#1B1B30` | `--color-card` |
| Card Foreground | `#F8FAFC` | `--color-card-foreground` |
| Muted | `#27273B` | `--color-muted` |
| Muted Foreground | `#94A3B8` | `--color-muted-foreground` |
| Border | `#312E81` | `--color-border` |
| Destructive | `#EF4444` | `--color-destructive` |
| On Destructive | `#000000` | `--color-on-destructive` |
| Ring | `#FFFFFF` | `--color-ring` |

**Color Notes:** Dark audio + play green

### Typography

- **Heading Font:** Righteous
- **Body Font:** Poppins
- **Mood:** music, entertainment, fun, energetic, bold, performance
- **Google Fonts:** [Righteous + Poppins](https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&family=Righteous&display=swap)

**CSS Import:**
```css
@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&family=Righteous&display=swap');
```

### Spacing Variables

*Density: 6/10 — Standard*

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `4px` / `0.25rem` | Tight gaps |
| `--space-sm` | `8px` / `0.5rem` | Icon gaps, inline spacing |
| `--space-md` | `16px` / `1rem` | Standard padding |
| `--space-lg` | `24px` / `1.5rem` | Section padding |
| `--space-xl` | `32px` / `2rem` | Large gaps |
| `--space-2xl` | `48px` / `3rem` | Section margins |
| `--space-3xl` | `64px` / `4rem` | Hero padding |

### Shadow Depths

| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)` | Subtle lift |
| `--shadow-md` | `0 4px 6px rgba(0,0,0,0.1)` | Cards, buttons |
| `--shadow-lg` | `0 10px 15px rgba(0,0,0,0.1)` | Modals, dropdowns |
| `--shadow-xl` | `0 20px 25px rgba(0,0,0,0.15)` | Hero images, featured cards |

---

## Component Specs

### Buttons

```css
/* Primary Button */
.btn-primary {
  background: #22C55E;
  color: #0F172A;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}

.btn-primary:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

/* Secondary Button */
.btn-secondary {
  background: transparent;
  color: #F8FAFC;
  border: 2px solid #1E1B4B;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}
```

### Cards

```css
.card {
  background: #0F0F23;
  border-radius: 12px;
  padding: 24px;
  box-shadow: var(--shadow-md);
  transition: all 200ms ease;
  cursor: pointer;
}

.card:hover {
  box-shadow: var(--shadow-lg);
  transform: translateY(-2px);
}
```

### Inputs

```css
.input {
  padding: 12px 16px;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  font-size: 16px;
  transition: border-color 200ms ease;
}

.input:focus {
  border-color: #1E1B4B;
  outline: none;
  box-shadow: 0 0 0 3px #1E1B4B20;
}
```

### Modals

```css
.modal-overlay {
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
}

.modal {
  background: white;
  border-radius: 16px;
  padding: 32px;
  box-shadow: var(--shadow-xl);
  max-width: 500px;
  width: 90%;
}
```

---

## Style Guidelines

**Style:** Dark Mode (OLED)

**Keywords:** Dark theme, low light, high contrast, deep black, midnight blue, eye-friendly, OLED, night mode, power efficient

**Best For:** Night-mode apps, coding platforms, entertainment, eye-strain prevention, OLED devices, low-light

**Key Effects:** Minimal glow (text-shadow: 0 0 10px), dark-to-light transitions, low white emission, high readability, visible focus

### Page Pattern

**Pattern Name:** Feature-Rich Showcase

- **Conversion Strategy:** Clear feature hierarchy. One key message per card. Strong CTA repetition.
- **CTA Placement:** Hero (sticky) + After features + Bottom
- **Section Order:** Hero (value prop) > Feature grid/cards (4-6) > Use cases or benefits > Social proof or logos > CTA

---

## Motion

**Scroll Reveal** (Subtle) — Trigger: scroll (viewport enter) | Duration: 300-400ms | Easing: `power1.out`

```js
gsap.from(el, { opacity: 0, y: 12, duration: 0.35, ease: 'power1.out', scrollTrigger: { trigger: el, start: 'top 90%', toggleActions: 'play none none reverse' } });
```

**Framework notes:** Requires the ScrollTrigger plugin registered once via gsap.registerPlugin(ScrollTrigger); Use matchMedia('(prefers-reduced-motion: reduce)') to skip non-essential motion and render the final state immediately

- ✅ Keep the y offset small (8-16px) so it reads as a fade, not a slide
- ❌ Don't reveal below-the-fold content needed for SEO/crawlers as invisible-by-default without a no-JS fallback
- ⚡ toggleActions 'play none none reverse' avoids re-triggering on every scroll direction change

---

## Anti-Patterns (Do NOT Use)

- ❌ Cluttered layout
- ❌ Poor audio player UX

### Additional Forbidden Patterns

- ❌ **Emojis as icons** — Use SVG icons (Heroicons, Lucide, Simple Icons)
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from consistent icon set (Heroicons/Lucide)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light mode: text contrast 4.5:1 minimum
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile
