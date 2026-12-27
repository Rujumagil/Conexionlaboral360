---
name: compas-design-standard
description: Design and refine the public sites, dashboards and mobile interfaces of Compás products with distinctive brand-specific art direction, useful interaction details and visual quality checks. Use for visual redesigns, new product surfaces, and polished frontend work; not for pure backend changes.
---

# Compás Design Standard

Design the interface as a real product for its actual audience, not as a generic AI website. Preserve the product's existing architecture, user journeys, routes, roles, permissions, and real data. A visual task does not authorize new automations or business logic.

## Before coding

1. Inspect the existing page, official logo, product vocabulary, actual working UI and approved brand guidance. Keep distinct identities for Compás Evolution and each product. Read [CL360](references/cl360.md) for Conexión Laboral 360.
2. Set one primary objective per surface, a short visual thesis, semantic color tokens, a type scale and spacing rhythm. Select 2–3 relevant real product references for comparison when available; borrow principles, never a recognizable design or copy. Avoid default palettes when the logo or brand gives a stronger foundation.
3. Plan the first viewport and the mobile story. Distinguish informative, promotional and operational screens. Prefer showing the actual product, using fictional demo data explicitly marked, over decorative stock scenes.
4. Implement with the existing stack. Use stable components, local optimized assets and unobtrusive motion that communicates state; no decorative animations that slow work, no arbitrary template libraries or gratuitous gradients.

## Polish

- Hierarchy rather than identical cards. Use whitespace, alignment, contrast and meaningful dividers; vary density according to task.
- Use a consistent family of accessible SVG icons only where they communicate something. Use action verbs and concrete, product-specific Spanish. Keep one primary CTA per context.
- Integrate all relevant states (empty, error, pending, success, disabled, loading and hover/focus); avoid implying unsupported functionality. Never invent testimonials, counts, pricing, outcomes or available integrations.
- On operational dashboards prioritize today's work, risk and next actions. For charts label units, dates and denominators; never rely on color alone. Use glass effects with restraint and sufficient contrast when the approved visual identity calls for them.
- Maintain keyboard navigation, visible focus, appropriate contrast, meaningful accessible names, responsive touch targets and reduced motion. No horizontal overflow at 320px.

## Release gate

Compare desktop and mobile screenshots before and after. Inspect full page, first viewport and actual interactions; verify the main CTA, navigation, form labels/errors, and no broken assets. Run targeted behavior regression tests before one consolidated CI validation. Preserve the existing technical stack and existing publication process. If the visual target is subjective, deliver a preview for direction before broad redesign.
