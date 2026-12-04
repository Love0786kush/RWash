---
name: RWash Admin
description: A light-only operations console for the RWash doorstep car wash business
colors:
  primary: "#2196F3"
  primary-light: "#90CAF9"
  primary-lighter: "#E3F2FD"
  primary-dark: "#0D47A1"
  primary-mid: "#1565C0"
  accent: "#64B5F6"
  neutral-bg: "#F5F8FB"
  surface-card: "#FFFFFF"
  border: "#B9D9F5"
  text-primary: "#0D47A1"
  text-secondary: "#1565C0"
  text-on-primary: "#FFFFFF"
typography:
  display:
    fontFamily: "Sora, Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 2.125rem
  title:
    fontFamily: "Plus Jakarta Sans, Inter, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.625rem
  body:
    fontFamily: "Plus Jakarta Sans, Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.25rem
  label:
    fontFamily: "Plus Jakarta Sans, Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1rem
rounded:
  sm: "4px"
  md: "8px"
  lg: "10px"
  xl: "16px"
  panel: "24px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.text-on-primary}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
  button-secondary:
    backgroundColor: "{colors.surface-card}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
  input:
    backgroundColor: "{colors.surface-card}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  chip:
    backgroundColor: "{colors.primary-lighter}"
    textColor: "{colors.primary-dark}"
    rounded: "{rounded.sm}"
    padding: "4px 8px"
  card:
    backgroundColor: "{colors.surface-card}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.panel}"
    padding: "24px"
  nav-item:
    backgroundColor: "{colors.primary-lighter}"
    textColor: "{colors.primary-dark}"
    rounded: "{rounded.lg}"
    padding: "8px 12px"
---

# Design System: RWash Admin

## Overview

**Creative North Star: "The Clean Workbench"**

The admin panel is a workbench: calm, legible, and built around the next action. BoardUI supplies the component grammar and spacing rhythm; RWash supplies the live database palette. The result is an Operate surface where owners and staff can scan bookings, operate the catalogue, read reports, and tune branding without relearning the interface.

The old brown card system is treated as evidence of function, not visual authority. No brand color is hardcoded into components. The admin is light-only; the saved DB theme is the single source of truth for primary, background, card, border, text, accent, and button colours.

**Key Characteristics:**
- BoardUI primitives with semantic tokens only.
- Sky Blue default palette, replaceable from Settings.
- Dense but breathable tables, forms, and cards.
- Light-only, responsive from 320px to 1920px.

## Colors

The palette is a clear operational blue: a confident primary against pale blue grounds and deep navy text.

### Primary
- **Signal Blue** (#2196F3): Primary buttons, active navigation, focus rings, and selected states.
- **Cloud Blue** (#90CAF9): Hover edges, chips, and secondary emphasis.
- **Pale Sky** (#E3F2FD): Page canvas, sidebar, and quiet surfaces.
- **Deep Navy** (#0D47A1): Headings, primary text, and high-contrast labels.

### Secondary
- **Cobalt Mid** (#1565C0): Secondary text and supports.
- **Ice Accent** (#64B5F6): Accent highlights and gentle tints.

### Neutral
- **Surface White** (#FFFFFF): Cards, inputs, popovers, and table surfaces.
- **Hairline Blue** (#B9D9F5): Dividers and component borders.

### Named Rules

**The Live Palette Rule.** No component hardcodes a brand colour. Every surface, label, border, and button reads a semantic token that maps back to the DB theme.

**The Status Rule.** Status meaning is carried by chips and text, never by decoration alone.

## Typography

**Display Font:** Sora with Plus Jakarta Sans fallback
**Body Font:** Plus Jakarta Sans with Inter and system fallback
**Label Font:** Plus Jakarta Sans

**Character:** The type system is functional and compact. Display is used sparingly for page titles; body carries operational detail; labels stay small and semibold for scanning.

### Hierarchy
- **Display** (600, 1.5rem, 2.125rem): Page and modal titles.
- **Title** (600, 1.125rem, 1.625rem): Section headings and card titles.
- **Body** (400, 0.875rem, 1.25rem): Forms, tables, and explanatory copy.
- **Label** (600, 0.75rem, 1rem): Field labels, chips, and metadata.

### Named Rules

**The Composite Type Rule.** Use BoardUI composite type utilities; do not rebuild type from stacked size, weight, and leading utilities.

## Layout

A permanent left rail holds navigation on desktop and becomes a drawer on phones. A sticky top bar carries the page title, Website/App scope switch, notifications, and profile. Content sits in one main column with a max width of 1600px, using 16px padding on phones and 24px from tablet upward. Tables scroll horizontally inside their panels rather than pushing the page into overflow.

## Elevation & Depth

Depth is quiet and structural. Cards use hairline borders and restrained shadows. Elevated popovers and dialogs use BoardUI's shadow tokens; nothing uses hard offset shadows.

### Named Rules

**The Flat-By-Default Rule.** Resting surfaces are flat. Elevation appears only for overlays, dialogs, and interactive lift.

## Shapes

Buttons and inputs use 8px to 10px radii. Panels and cards use 16px to 24px radii. Chips are compact pills. Borders are one pixel and semantic.

## Components

### Buttons
- **Shape:** Medium 10px radius, small 8px radius.
- **Primary:** Signal Blue background, white text, BoardUI press motion.
- **Secondary:** White surface, Hairline Blue border, Deep Navy text.
- **Focus:** Two-pixel Signal Blue focus ring.

### Inputs
- **Shape:** 8px radius, one-pixel border, white surface.
- **Focus:** Signal Blue ring with border shift.
- **Error:** BoardUI error token and explicit helper text.

### Chips
- **Style:** Pale Sky background, Deep Navy text for neutral states; semantic status tokens for success, warning, and error.
- **State:** Selected chips use Signal Blue tints.

### Cards / Containers
- **Corner Style:** 24px panel radius.
- **Background:** Surface White on Pale Sky canvas.
- **Border:** Hairline Blue.
- **Shadow:** BoardUI card or dropdown token only when elevated.

### Navigation
- **Style:** Icon plus label rows in the left rail.
- **Active:** Pale Sky surface, Deep Navy text, Signal Blue accent.
- **Mobile:** Drawer over a light blur overlay.

## Do's and Don'ts

### Do:
- **Do** use BoardUI components and semantic tokens for every UI element.
- **Do** let Settings change the whole admin palette through DB-driven CSS variables.
- **Do** keep tables readable at 320px with internal horizontal scrolling.

### Don't:
- **Don't** use raw brown, dark-mode, or palette color classes in JSX.
- **Don't** hardcode brand hex values in components.
- **Don't** use emoji as icons.
