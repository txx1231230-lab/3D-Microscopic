# A Drop of Pond Water · 池塘一滴水

An interactive 3D microscope. Start above a drop of pond water, double-click something alive, and keep zooming: 10× to about 15,000,000×, from the whole drop to the base pairs of DNA. Everything is modelled and animated in code; there are no downloaded models, textures or videos.

## Run it

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:5178. For the optimised build, run `npm run build`, then `npm run preview` (http://localhost:5179).

It needs a browser with WebGL 2.

## Controls

| Action | Result |
| --- | --- |
| Double-click (or double-tap) a creature | Lock on, follow it, see its anatomy |
| Double-click a part, or click its label | Dive into that part |
| Scroll or pinch | Zoom continuously through every scale |
| Drag / right-drag | Turn / slide the view |
| Enter / Backspace | One level deeper / back out |
| 1 to 8 | Studio light, Brightfield, Darkfield, Phase contrast, Interference contrast, Fluorescence, SEM, TEM |
| 0 | Automatic imaging: light at large scales, electrons at small ones |
| L / Space / H | Labels / freeze time / hide the interface |

The ruler on the right is also a control: drag it to zoom, or click a name on it to fly there. The interface switches between English and 中文.

## Where the dives lead

| Start | Passes through | Ends at |
| --- | --- | --- |
| Water flea | gut epithelium, mitochondrion | ATP synthase in the inner membrane |
| Water flea, heart | striated muscle | actin and myosin |
| Paramecium | ciliated cortex | the 9 + 2 axoneme |
| Paramecium, macronucleus | nucleus, chromatin | the DNA double helix |
| Diatom | silica valve | 50 nm pores and silica spheres |
| Bacteria | freeze-fractured cell | flagellar motor |
| Euglena | pellicle strips | phospholipid bilayer and ion channels |
| Volvox, Spirogyra | chloroplast | thylakoid membrane |

Magnification is defined as 127 mm divided by the width of the field, so 40× shows 3.2 mm and 500,000× shows 254 nm. The scale bar is computed from the camera, not from the readout.

## What is simplified

- Creatures are drawn more crowded than in most real drops, so there is always something to watch.
- A few nanoscale scenes are shared between species. Their titles and notes change to suit, and the notes say when a scene stands in for a relative. Zooming from a round diatom, for example, shows the lattice of a boat-shaped one.
- Real electron microscopes need dead, coated or sectioned specimens in a vacuum. Here the electron styles are applied to moving models, and colour in them is false colour.
- "Studio light" is not a real microscope mode. It is there for the clearest view of form.

## How it is built

TypeScript, three.js (WebGL 2) and Vite.

- `src/engine/`: the zoom director, which nests separate scenes so precision never runs out; one material that can render every imaging mode; depth of field and tone mapping; the governor.
- `src/pond/`: the drop, the creatures and their behaviour.
- `src/deep/`: the cellular and nanoscale scenes.
- `src/ui/`: readouts, labels, input and text in both languages.

**Keeping cool.** The governor caps rendering at 60 frames a second, lowers it to 30 when the window is not focused, and adjusts resolution to hold a frame-time budget. After 25 seconds without input it also drops to 30. "Controls" has a low-power option.

## Check it

With `npm run preview` running, and Google Chrome installed:

```bash
npm run verify
```

It uses the real mouse wheel, double-clicks and keys to lock all ten kinds of creature, zoom each one past 500,000× and back, compare the scale bar with projected geometry, switch all eight modes at five scales, watch the animals hop, hunt and turn away from obstacles, repeat the gestures as touch events, and measure frame rate.

`node tools/gallery.mjs` captures the pictures in `gallery/` again.
