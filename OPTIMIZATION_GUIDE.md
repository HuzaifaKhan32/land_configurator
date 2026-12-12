# 3D Land & Plot Showcase — Blender & `gltf-transform` Optimization Pipeline

Follow these steps before dropping your production `.glb` into `public/models/land.glb` so the scene loads fast and stays smooth on desktop and mobile.

---

## 1. Blender Pre-Export Checklist

1. **Decimate background & distant terrain**
   - Select your distant mountains, surrounding foliage, or decorative buildings.
   - Add **Modifier → Decimate → Collapse** (ratio `0.2`–`0.4`) and apply it.
   - Aim for **< 100k triangles total** across the entire `.glb` for snappy mobile performance.
2. **Keep every interactive plot cleanly named & separated**
   - Each clickable parcel must be its own separate object (or named parent node) in the Outliner, e.g.:
     - `Ridge_Crest_North`, `Plot_A12`, `Villa_Lot_04`, etc.
   - Avoid generic names like `Cube.001` or joining all plots into a single mesh.
3. **Prevent Z-Fighting against the terrain**
   - Either elevate each plot's top surface **`0.04m – 0.15m`** above the terrain mesh, **or** give each plot a **beveled skirt** extending `-0.3m` down into the terrain (using `Shrinkwrap` + `Solidify` modifiers in Blender).
4. **Apply Transforms (`Ctrl + A`)**
   - Select all objects → `Ctrl + A` → **All Transforms** (Location, Rotation, Scale) so bounding-box calculations (`areaSqm`, `dimensions`, top-down camera framing) match real-world meters (`1 Blender Unit = 1m`).
5. **Bake Lighting / Ambient Occlusion (Optional, huge FPS win)**
   - In Cycles, bake **Ambient Occlusion** or **Combined** diffuse lighting onto a single `1024×1024` or `2048×2048` texture atlas for static terrain/roads, and plug it into a simple `Principled BSDF` (Roughness `0.85`, Metallic `0.0`).
   - Avoid real-time procedural shader nodes (Noise/Musgrave/Bump chains), which do not export to glTF.
6. **Blender glTF Export Settings (`File → Export → glTF 2.0 (.glb)`)**
   - **Format:** `glTF Binary (.glb)`
   - **Include:** Selected Objects / Visible Objects
   - **Transform:** `+Y Up` checked
   - **Data → Mesh:** Apply Modifiers checked, Normals checked, Vertex Colors (only if used)
   - **Compression:** Leave unchecked if running `gltf-transform` afterwards (recommended).

---

## 2. CLI Optimization with `gltf-transform`

Install the CLI globally or run via `npx`:

```bash
npm install -g @gltf-transform/cli
```

### Option A: Meshopt Compression (Recommended — fast CPU decompression & great ratio)

```bash
# 1. Remove duplicate accessors/materials & unused nodes
gltf-transform dedup land.raw.glb step1.glb
gltf-transform prune step1.glb step2.glb

# 2. Resize oversized textures to max 1024px & convert to WebP
gltf-transform resize step2.glb step3.glb --width 1024 --height 1024
gltf-transform webp step3.glb step4.glb --quality 80

# 3. Quantize attributes & apply Meshopt geometry compression
gltf-transform quantize step4.glb step5.glb
gltf-transform meshopt step5.glb public/models/land.glb --level medium
```

### Option B: Draco Compression (Smallest file size for heavy terrain)

```bash
gltf-transform optimize land.raw.glb public/models/land.glb \
  --compress draco \
  --texture-compress webp \
  --texture-size 1024 \
  --join false \
  --flatten false
```

> **CRITICAL:** Always pass `--join false --flatten false` (or avoid `join`/`flatten` steps). Merging meshes would collapse your individual named plot meshes into one object and disable per-plot clicking and highlighting!

### Option C: Built-in Project Script (No global CLI required)

Place your raw Blender export at `public/models/land.raw.glb` and run:

```bash
npm run optimize:model
```

---

## 3. Runtime Performance in React Three Fiber (`LandCanvas.tsx`)

- **`dpr={[1, 2]}`:** Caps device pixel ratio at `2` so high-DPI mobile screens stay crisp without burning GPU fill-rate.
- **`frameloop="demand"`:** The GPU renders **only** when OrbitControls moves, camera animations step, hover/selection changes, or filters update (`invalidate()`). Idle GPU/battery usage stays near 0%.
- **Draco & Meshopt Support:** `useGLTF(MODEL_URL, true, true)` is configured so compressed `.glb` files decode automatically.
- **`<Suspense>` Loading Overlay:** Displays smooth download progress while `/models/land.glb` streams in.
- **Clean Unmount Disposal:** Cloned plot materials and dynamically created `EdgesGeometry` outlines are tracked and disposed on unmount (and original materials restored cleanly for React StrictMode).
