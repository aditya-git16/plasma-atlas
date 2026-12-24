# The plasma zoo

An interactive 3D map of fifteen plasmas, from a candle flame and a neon sign to a tokamak and the centre of the Sun. It runs entirely in the browser.

**Live:** https://aditya-git16.github.io/plasma-zoo/

![The plasma zoo](docs/screenshot.png)

- **Right** is denser, **back** is hotter.
- **Height** is how many Debye lengths fit across the plasma, in powers of ten. The floor is where something stops being a plasma.
- The **pool of colour** on the floor is the range of real values. The marker is one typical point.

Click a plasma to see its Debye length, plasma frequency, Debye number and collision rate, and to compare it with the last one you opened. Click the floor to make your own. Add a name to the address to open one directly, such as `#tokamak` or `#appj`.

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
| `src/zoo.ts` | The fifteen plasmas: values, ranges, sources and text |
| `src/scene.ts` | The map: floor, camera, picking, labels |
| `src/specimens.ts` | The fifteen models |
| `src/volume.ts` | How the glow is drawn |
| `src/panel.ts` | The numbers beside the map |
| `src/page.ts` | The table and equations, written into the page at build time |

To add a plasma, add an entry to `src/zoo.ts` and a model with the same `id` in `src/specimens.ts`.

## What to trust

- The formulas are checked against the table of typical plasmas in the NRL Plasma Formulary (2016, p. 40). Two collision rates in that table disagree with the formula printed on p. 28 of the same document; the formula is used here. See `tests/physics.test.ts`.
- Each plasma in `src/zoo.ts` is marked as measured, predicted or estimated, with its sources. The neon sign is an estimate, scaled from a smaller laboratory discharge.
- The models, glow and motion are illustrations. They are not to scale and do not solve any plasma equations.

## Licence

MIT. Built with AI assistance.
