# Plasma Atlas

An interactive 3D map of twenty-one plasmas, from a candle flame and a neon sign to a tokamak and the centre of the Sun. It runs entirely in the browser.

**Live:** https://aditya-git16.github.io/plasma-atlas/

![Plasma Atlas](docs/screenshot.png)

- **Right** is denser, **back** is hotter.
- **Height** is how many Debye lengths fit across the plasma, in powers of ten. It can also show electron pressure, collisions or magnetic field.
- The **pool of colour** on the floor is the range of real values. The dot is one typical point. Models that would overlap stand a little aside, with a line back to the exact dot.

Click a plasma to see its numbers and compare it with the last one you opened. Click the floor to make your own.

- **Wave** shines anything from radio to X-rays through every plasma and shows whether it passes, reflects or is absorbed. On the floor, a dotted wave runs up to the density where it must stop, stretching as it gets there. Click a plasma to see why: three questions, answered with its own numbers, and what every other wave would do. **How waves work** gives the general theory.
- **Tours** are three short guided walks with an animated drawing for every step: what makes a plasma, why radio goes silent, and three ways to fusion.
- **What is a plasma?**, below the map, covers the basics in six short cards with small animations: how a gas is ionised, how much of it, and why it acts as one.
- **Figure** saves the flat map as SVG or PNG, with up to five of your own plasmas on it.
- **Copy link** reopens the same view. `#tokamak` opens one plasma; `#show=space&height=field`, `#wave=6` and `#tour=radio.3` work too.

## Run locally

Needs Node 22+.

```sh
npm ci
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Checks the physics and the data |
| `npm run build` | Type-checks and builds the site into `dist/` |
| `npm run smoke` | Uses the built site in Chrome |

## Where things are

| File | What it holds |
| --- | --- |
| `src/physics.ts` | All the formulas, and number formatting |
| `src/zoo.ts` | The plasmas: values, ranges, sources and text |
| `src/scene.ts` | The map: floor, camera, picking, labels |
| `src/specimens.ts` | The models |
| `src/volume.ts` | How the glow is drawn |
| `src/panel.ts` | The numbers beside the map |
| `src/explain.ts` | Why a wave passes, bounces or is absorbed in a given plasma |
| `src/diagrams.ts` | The animated drawings beside the map |
| `src/basics.ts` | The "What is a plasma?" cards |
| `src/tours.ts` | The guided tours |
| `src/figure.ts` | The figure for papers and slides |
| `src/state.ts` | Links that reopen a view |
| `src/page.ts` | The table and equations, written into the page at build time |

To add a plasma, add an entry to `src/zoo.ts` and a model with the same `id` in `src/specimens.ts`.

## What to trust

- The formulas are checked against the table of typical plasmas in the NRL Plasma Formulary (2016, p. 40). Two collision rates in that table disagree with the formula printed on p. 28 of the same document; the formula is used here. See `tests/physics.test.ts`.
- Each plasma in `src/zoo.ts` is marked as measured, predicted or estimated, with its sources. The neon sign is an estimate, scaled from a smaller laboratory discharge.
- The wave treats each plasma as a flat sheet of free electrons with collisions (Drude model, both faces reflecting). It is checked against exact results for thin sheets, tunnelling and weak absorption. It leaves out magnetic fields, light absorbed by atoms, scattering and shape.
- Magnetic fields are given only where a value is known. Gyroradius and beta are checked against the NRL formulary.
- Inside Jupiter the electrons are quantum, so its classical numbers are only labels.
- In the drawings beside the map, percentages, ratios and bars are computed. Motion, sizes and wavelengths are chosen so that they can be seen, and how long fusion fuel is held is a rough figure.
- The models, glow and motion are illustrations. They are not to scale and do not solve any plasma equations. Fast events are slowed down enormously: the fusion capsule, the tin droplet, the RF sheaths and lightning.

## Licence

MIT. Built with AI assistance.
