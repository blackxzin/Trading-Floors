# Assets

No third-party 3D models, textures, fonts or audio are used anywhere in `frontend/`. Every object
in the 3D scene (desks, PCs, characters, the elevator, the rooftop lounge, the tower exterior
shell, the lobby, the ground-level street/trees/cars, the skyline silhouette, the sky) is built
from Three.js/React Three Fiber primitives (box, cylinder, sphere, cone, dodecahedron, plane
geometries with standard/physical/basic materials, instanced meshes for the distant city lights),
procedurally generated and styled in code. The twilight sky dome (`scene/NightBackdrop.tsx`) is a
single sphere geometry with per-vertex colors computed at runtime (no HDRI/skybox texture asset).

`@react-three/drei`'s `<Stars>` and `<Text>` components are code (npm packages, MIT-licensed, part
of the project's existing dependencies — see `frontend/package.json`), not downloaded art assets:
`<Stars>` generates its starfield geometry at runtime, and `<Text>` renders using a system/default
font via `troika-three-text`, not a bundled font file.

Boss's v4 art-direction pass (skyline/cars/trees) considered CC0 packs (e.g. Kenney City/Car Kit,
Quaternius nature) but kept everything procedural for this round to avoid adding a binary asset
pipeline mid-pass; revisit if the low-poly primitives aren't good enough after review.

If a CC0 asset (model, texture, font, sound) is ever added, list it here with its source URL and
license before use.
