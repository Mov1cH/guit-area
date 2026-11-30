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

## Refonte v2 « ampli vintage » (fait foi ; prévaut sur tout ce qui suit)

**Pourquoi.** Retour du porteur sur la v1 : « horrible, ça fait trop IA ». Diagnostic : bleu nuit + indigo
`#4338CA` + vert néon est la palette la plus vue des gabarits générés (c'est mot pour mot le résultat
« Music Streaming » de la base) ; tout était dans des cartes à bordure 1 px identiques ; typo sans caractère
(Plus Jakarta partout) ; vides énormes et contrôles au poids égal. La décision D3 (palette) est donc rouverte et tranchée ici.

**Recherches (ui-ux-pro-max).** `--domain style "vintage analog warm editorial"` → *Vintage Analog* (crème, sépia,
chaleur) + *Editorial Grid / Magazine* (hiérarchie typographique, filets) ; `--domain color "warm dark amber music"`
→ profil *Music Instrument Learning* (rouge musical + ambre chaud) ; `--domain typography "condensed grotesque editorial bold"`
→ *Barlow Condensed* pour les titres d'impact. Aucun résultat pour « music instrument tactile » : la direction
« touche de guitare » vient du cadrage, pas de la base.

**Direction.** Studio, façade d'ampli et partition. Fond charbon chaud, texte crème, **une seule couleur vive : l'ambre
« voyant d'ampli »** (action principale, tête de lecture, état allumé : métronome, annonce, boucle) ; laiton pour les
accents textuels ; palissandre/nickel/nacre réservés au motif de la touche. Aucune teinte bleue ni violette en dehors des pistes.

| Rôle (token sémantique) | Sombre « studio » (défaut) | Clair « papier » |
|---|---|---|
| Fond `--color-background` | `#141110` charbon | `#F4EDE1` papier |
| Surface `--color-card` | `#1C1816` | `#FBF7F0` |
| Texte | `#F2E8D5` crème | `#221C17` encre |
| Secondaire | `#B3A58F` sable | `#5F5347` |
| Filet / bordure forte | `#3A322C` / `#8C7C68` | `#DCCFBA` / `#7A6A57` |
| Sélection `--color-primary` | crème imprimée `#F2E8D5` sur charbon | encre `#221C17` sur papier |
| Accent texte `--color-primary-text` | laiton `#D9BD85` | `#7A5410` |
| **Action `--color-action`** | **ambre `#F2A33A`** (texte `#1A1208`) | **`#A85A05`** (texte blanc) |
| Incertitude `--color-warning` | sarcelle `#7CC2B9` (pointillés) | `#2D6E67` |
| Erreur (texte) | `#F08A7B` | `#9C1F19` |
| Touche | palissandre `#3B2619`, frettes nickel `#A39782`, cordes `#D8CCB7`, sillet/doigts nacre `#EFE4CF` | idem (le bois reste du bois) |

Contrastes vérifiés automatiquement (`web/src/styles/contrast.test.ts`, 70 cas dont doigts sur nacre, cordes et frettes sur palissandre).

**Typographie.** *Barlow Condensed* 500-700 (titres, noms d'accords, étiquettes en capitales espacées `.label-caps`,
boutons) + *Instrument Sans* 400-600 (texte d'interface) ; *JetBrains Mono* seulement pour tablatures, BPM, temps et
pourcentages. Toutes OFL 1.1, auto-hébergées (@fontsource). Accord en cours 80 px (128 px dès 1440), suivant 40 px.
Plus Jakarta Sans et Righteous sont retirées.

**Moins de cadres.** Séparation par l'espace, des filets fins (`border-b`, `divide-y`) et deux niveaux de fond ; une
seule « carte » sur l'écran Apprendre (l'accord en cours, le héros). Rayons réduits (2-8 px). Pas d'icône décorative
collée à chaque libellé : les icônes restent pour les commandes.

**Motifs.** La touche de guitare est le motif de la marque : diagramme d'accord en palissandre (sillet en os, frettes
nickel, cordes filées plus épaisses dans les graves, repères nacrés, noms des cordes), bande de touche (`FretboardBand`,
espacement réel des frettes) en tête du formulaire d'accueil et comme barre de progression de l'analyse (curseur ambre
qui remonte le manche). Grille d'accords = partition qui défile (barres de mesure, accord en cours en ambre). Rythmique =
bande de lecture (filets de temps, tête de lecture ambre), plus de tuiles. Analyse = liste façon pochette de disque (01, 02…).

**Écrans.** Accueil : titre éditorial en capitales condensées (« Apporte ton morceau. / On le joue ensemble. »),
formulaire intégré sans pointillés, « Comment ça se passe » en trois colonnes séparées par des filets (pas de cartes 1-2-3),
morceaux en cours en liste numérotée. Apprendre ≥ 1280 px : deux colonnes (accord + touche | rythmique, arpèges, pistes
séparés par des filets) : plus de colonne Pistes vide. Mobile : onglets soulignés, lecteur compact (vitesse pleine largeur,
décompte flottant au-dessus du lecteur).

**Voix (brand).** Un prof de guitare, pas une appli : « On relève les accords », « Accorde ta guitare pendant ce temps »,
« Commence lentement : la vitesse viendra toute seule ». Bouton principal : « Relever les accords ».

**Logo (design).** Case de diagramme d'accord crème (sillet épais, 4 cordes, 3 frettes) avec un seul doigt posé en
ambre, le voyant allumé ; mot-symbole GUIT AREA en Barlow Condensed 700 capitales. Fichiers : `brand/logo-mark.svg`,
`brand/logo-full.svg`, `web/public/favicon.svg`. Pas de générateur d'images IA (aucune clé configurée) : SVG dessiné à la main.

**Check-list Pre-Delivery (v2).** Contrastes des deux thèmes testés ; 375 px sans défilement horizontal (e2e) ; cibles ≥ 44 px ;
focus visible (anneau crème/encre) ; mouvement réduit inchangé ; icônes Lucide uniquement, aucun emoji ; aucune valeur brute
(`validate-tokens` : 0 violation) ; axe sans violation sérieuse ; data-testid inchangés. Limite connue : à 1440×900 en niveau
Avancé avec 6 pistes, la colonne de droite défile pour atteindre les dernières pistes.

> La section ci-dessous (v1) reste pour l'historique ; ses couleurs, typos et logo sont **remplacés** par la v2.

## Ajustements Guit Area v1 (historique, remplacé par la Refonte v2)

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
