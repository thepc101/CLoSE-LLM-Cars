# 16

A quiet, endless driving game that runs in the browser. Procedural landscapes, changing weather, and three little 4x4s. Built with three.js and TypeScript, made to be deployed on Vercel.

## Play

- `W A S D` or arrow keys: throttle, brake, reverse, steer
- `Space`: handbrake
- `C`: switch between chase and cockpit view
- `H`: toggle headlights
- `R`: reset to the road
- `Esc`: pause menu
- Mouse drag and scroll: look around and zoom

On the title screen:

- `world`: seed and road character (gentle, normal, winding)
- `style`: time of day (morning, golden hour, dusk, night) and weather (auto, clear, rain, snow)
- `vehicle`: three vehicles with six paint colours each
- settings: graphics preset, render scale, volume and control reference

URL parameters work too, for example `/?seed=umi-2048&time=night&weather=snow&vehicle=koma&paint=2`.

## What is in the world

- Endless seeded terrain with coast, rice country, old towns, sakura avenues, willow paths, cedar forest, maple valleys, highlands, jungle, mountain passes and snow country
- Roads stream in ahead of the car: sometimes paved, sometimes gravel, with some that are not roads at all. That is fine.
- Bridges (suspension, timber trestle, timber beam, stone arch) appear where the land drops away
- Real 3D models for trees, plants, rocks, houses, campsites and the three vehicles
- Small landmarks: campsites, tea houses, hot springs, shrines, pagodas, lookouts and torii paths
- Weather driven by region: rain, snow, mist and fog, with wet roads, puddles, snow cover and reflective water
- Soft synthesised audio: engine, tyres, wind, rain, birds and night insects

## Run locally

```sh
npm install
npm run dev
```

Open http://127.0.0.1:5173.

## Build

```sh
npm run build
npm run preview
```

## Deploy to Vercel

Import the repository in Vercel. `vercel.json` already sets the framework, build command and output directory, so no extra configuration is needed. The game is fully static and works offline after first load.

## Project layout

- `src/render`: sky and weather shading, lighting presets, material patching, post processing
- `src/world`: terrain, road generation, bridges, scenery streaming, water, particles, biome definitions
- `src/car`: vehicle loading, cockpit interior, camera rigs, driving physics
- `src/core`: noise, RNG, input, audio
- `src/ui`: title screen, HUD, settings
- `src/assets`: glTF loading and baking helpers
- `public/models`: CC0 model assets
- `tools`: small Playwright helpers used while developing

## Assets and licenses

- Code: MIT (see `LICENSE`)
- Vehicles: Kenney Car Kit, CC0 (see `public/models/cars/Kenney-License.txt`)
- Trees, plants, rocks, props, village buildings: Quaternius packs, CC0, converted from the CC0 glTF files in `trebeljahr/quaternius-showcase`
- Water: three.js `Water` addon (MIT)
- Font: Manrope (SIL Open Font License)
