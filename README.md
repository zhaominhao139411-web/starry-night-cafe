# Night Cafe — painted still

A scene-only reconstruction test for the 'cafe terrace at night' moment of starrynightrider.com.
No gameplay. No 3D model files. The sky is a painting made offline; every other surface is painted by a shader.

## Run

```bash
cd output/night-cafe-still
python3 -m http.server 8123     # then open http://127.0.0.1:8123/
```

Camera override: `?cam=x,y,z,tx,ty,tz&fov=52`, and `?mt=0.075` sets the moon's size
(`?mt=0` takes it away; anything above 0.075 makes it bigger).

## The sky is baked, not shaded

`tools/paint_sky.py` paints a view-aligned canvas (200 x 72 degrees, 3000x1100):

- a flow field from three whorls plus a wind, laid down as ~53,000 tapered, bowed strokes
  in four passes (120-210 px down to 16-34 px), colours from a measured ultramarine-to-cream ramp
- twelve stars, each a hot heart, a soft halo and rings of short dashes
- the crescent, with its own rings of paint

It takes ~2 s and is deterministic (seed 11). Re-bake with:

```bash
python3 tools/paint_sky.py src/sky_paint.png
```

The dome shader (`sky.frag`) maps view direction to that canvas, rotated to the camera
(`uAz0`) so the whorls and moon land where the composition wants them. Because the canvas
is a view window rather than a full sphere, its edges fade to dark; rotate far enough and
you leave the painted patch — the price of getting stroke density right at 1600 px.

## The town is painted by the shader

`paint.frag` maps world position to a surface frame, lays three grids of tapered dabs
(46 / 19 / 5.5 cm cells, a directional angle per material), lights them with four warm point
lights plus a cold moon, and adds a screen-derivative bump so each stroke catches the lamp.
`post.glsl` grades it (exposure, ACES, cool shadows / warm highlights, vignette, grain) and
`bloom.glsl` pulls the lights out, blurs them twice and lays them back.

## Honest score

Whole view: ~75%. The night reads, the terrace glows, the sky has his hand in it.
Close up: ~45%. The wall strokes are still chips rather than brush marks; the diners are shapes.

Next three moves, in order of return:
1. wall strokes: longer, fewer, with real bow and end-taper, and a warmer bounce at the base
2. figures: silhouette heads and shoulders rather than boxes, seated at the right height
3. the awning: soften its edge, add the scalloped valance as one strip, let the lamps pool on it
## The merged page (index.html)

One page now holds both: the cafe terrace at night, and a sky whose paint moves.

- `src/sky_flow.png` stores the stroke direction (double angle in R/G) and how sure it is (B).
- `src/shaders/sky_live.frag.glsl` samples the painted sky twice, sliding each copy along its
  own strokes and cross-fading between them, so the whole sky breathes without moving.
- About 1.4 s after load, `uAlive` goes 0 -> 1 over 5 s: the still canvas comes alive.

`ceiling.html` is the same technique seen from indoors: a room with a round opening to the sky.

```bash
python3 -m http.server 8123     # http://127.0.0.1:8123/
```
## Walking (index.html)

Click the canvas to lock the pointer, then:

| key | what it does |
|---|---|
| click | take the mouse; Esc lets go |
| W A S D | walk (1.55 m/s) |
| Shift | run (3.4 m/s) |
| Space | jump (1.7 m eye height, 9.8 m/s gravity) |
| mouse | look (yaw + pitch, clamped) |

You stand 1.66 m off the ground, the camera bobs and tilts a little while you walk,
the terrace is a 0.26 m step you can walk up, and the cafe wall, houses, awning posts
and tables are solid. The sky is fixed to the world, so turning your head does not drag it.

`?go=KeyW:2000` holds a key down for N ms on load (handy for headless tests).
## Walking, hearing, going inside

| | |
|---|---|
| click | take the mouse (and start the sound) |
| W A S D | walk 1.55 m/s, Shift to run 3.4 m/s |
| Space | jump, 9.8 m/s gravity |
| door at the left of the terrace | open: walk through into the room |

Footsteps are synthesised in Web Audio, no sample files: a band-passed noise burst per stride
(0.74 m walking, 0.98 m running) plus a high-passed splash on the wet cobbles, through a
procedural convolution reverb (1.15 s of decaying noise) so the street answers you.

Running widens the view from 72 to 78 degrees; stopping sinks the camera 4.5 cm and lets it rise.

The room inside has a floor, ceiling, three walls, a bar with bottles, a lit back window,
a lamp, two tables and chairs, and its own two lights.

On a phone: drag to look, the bottom-left stick to walk, the bottom-right button to jump.
## The painting moves

`tools/make_flow.py` reads `src/sky_photo.jpg` and writes `src/sky_photo_flow.png`
(structure tensor: R/G carry the stroke direction doubled, B how sure it is).
`sky_live.frag` samples the painting twice, sliding each copy along its own strokes
and cross-fading between them (the same two-phase advection the town sky uses),
amplitude scaled by the flow's coherence. It starts when `uAlive` rises, ~1.4 s after load.

`?t0=6` offsets the sky clock (handy for comparing two frames).
## Our sky, his moon

The sky is the one painted offline by `tools/paint_sky.py` (baked with `NO_MOON=1`,
so no moon of ours is in it). The moon alone is cut from the painting and pasted on the
dome as a small plane fixed in the world (`uMC/uMR/uMU/uMTan` in `sky_live.frag`), so
it keeps his crescent and its rings while everything else stays ours.

`tools/make_moon.py` makes `src/moon.png`: the disc and its ring, cropped tight
(132 px of the painting, upscaled to 512), with a radial alpha that is solid in the
middle and gone at the rim. The moon runs off the picture's top-right corner, so what
had to be clamped there is faded over 20 px and never shows as a cut; the shader fades
the patch well inside its own border for the same reason. Re-bake with:

```bash
python3 tools/make_moon.py src/moon.png
```

`uMTan` is the moon's tangent radius, the same on both axes so it cannot be squashed;
0.075 puts it at about 110 px on a 1400 px wide window. The picture follows the window
size, and a tall window opens the vertical angle (up to 100 degrees) so a phone still
sees the terrace and the moon in one frame.
