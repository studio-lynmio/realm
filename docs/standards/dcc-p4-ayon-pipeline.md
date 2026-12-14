# Production Pipeline Standards: Perforce (`p4d`), AYON, DCC & Dual Engine (UE5 + Unity)

- **Status**: Draft Baseline (Parked — ready for refinement when production pipeline standardization resumes)
- **Date**: 2026-12-15
- **Scope**: Multi-machine, fully remote 3D character & asset production across **Perforce (`p4d`)**, **AYON**, **Maya**, **Marvelous Designer (MD)**, **ZBrush**, **Substance 3D Painter (SP)**, **Unreal Engine 5 (UE5)**, and **Unity**.
- **System Boundary**: **Realm (`lynmio-realm`)** remains the sole ontology & workflow SSOT (`docs/architecture.md`). This standard governs the **production execution plane** (AYON + Perforce + DCC + Engines) so assets, paths, and naming are consistent before Phase 6 one-way Windmill CE integration.

---

## 1. Perforce (`p4d`) Repository & Storage Standard

### 1.1 Depot & Stream Topology

Use **Streams Depots** to keep heavy DCC source files, published interchange assets, and dual-engine projects isolated so engine caches or engine-specific imports never pollute DCC workspaces:

```text
//lynmio-art/main/                  # DCC source files & AYON work/publish tree
  ├── projects/<project_code>/
  │   ├── assets/                   # Characters, Garments, Props, Environments
  │   │   └── <asset_type>/<asset_name>/
  │   │       ├── work/             # Active DCC scenes (Maya, ZBrush, MD, SP)
  │   │       └── publish/          # Immutable AYON-published versions (v001, v002...)
  │   ├── shots/                    # Layout, Animation, Lookdev shots
  │   └── library/                  # Shared avatars, base meshes, materials, LUTs
//lynmio-ue5/main/                  # Unreal Engine 5 project(s)
  └── <ProjectName>/Content/...     # Imported .uasset / .umap (pulled via AYON Loader)
//lynmio-unity/main/                # Unity project(s)
  └── <ProjectName>/Assets/...      # Imported .prefab / .mat / .fbx / .meta
```

- **Formal 3D binaries live exclusively in Perforce (`p4d`)**. Realm stores only `p4://...` URIs and Changelist numbers; Cloudflare R2 is reserved for optional web previews (turntable MP4, QC screenshots, JSON reports).

### 1.2 Multi-Machine Remote Workspace Rules

- **Workspace Naming**: `<user>_<machine>_<depot>` (e.g., `micho_win4090_art`, `micho_macstudio_art`, `micho_win4090_ue5`). Never share one Perforce client workspace across two physical machines.
- **Root Mapping**: Use consistent short root paths per OS (e.g., `D:\p4\lynmio-art` on Windows, `~/p4/lynmio-art` on macOS) and bind them in AYON Roots so cross-machine path resolution stays automatic.
- **Exclusive Lock (`+l`)**: Mandatory on all non-mergeable binary assets to prevent remote edit collisions.

### 1.3 Baseline `p4 typemap`

Apply via `p4 typemap` (adjust revision cap `+S<n>` based on server disk budget):

```text
TypeMap:
    # --- Unreal Engine 5 (Exclusive Lock, Binary) ---
    binary+l    //....uasset
    binary+l    //....umap
    binary+l    //....ubulk
    binary+l    //....upk

    # --- Unity (Binary assets locked; YAML prefabs/scenes locked to avoid merge corruption) ---
    binary+l    //....unity
    binary+l    //....prefab
    binary+l    //....asset
    binary+l    //....controller
    binary+l    //....mat
    text        //....meta
    text        //....cs
    text        //....shader
    text        //....hlsl

    # --- DCC Source Files (Exclusive Lock) ---
    binary+l    //....mb
    text+l      //....ma
    binary+l    //....ztl
    binary+l    //....zpr
    binary+l    //....zprj
    binary+l    //....zpac
    binary+l    //....avt
    binary+lS10 //....spp
    binary+l    //....sbs
    binary+l    //....sbsar
    binary+l    //....psd
    binary+l    //....psb

    # --- Interchange & Caches (Locked; cap heavy simulation caches) ---
    binary+l    //....fbx
    binary+l    //....usd
    binary+l    //....usdc
    text+l      //....usda
    binary+lS5  //....abc
    binary+lS5  //....vdb

    # --- Textures (Uncompressed storage +S for heavy EXR/TIF bakes) ---
    binary+l    //....png
    binary+l    //....tga
    binary+l    //....jpg
    binary+lS10 //....tif
    binary+lS10 //....tiff
    binary+lS10 //....exr
    binary+l    //....hdr

    # --- Video / Previews (Keep limited revisions) ---
    binary+S3   //....mp4
    binary+S3   //....mov
```

### 1.4 Baseline `.p4ignore`

Place at workspace root and set `P4IGNORE=.p4ignore`:

```gitignore
# OS & Editor Junk
.DS_Store
Thumbs.db
desktop.ini
*.tmp
*.bak
~$*

# Unreal Engine 5
Saved/
Intermediate/
DerivedDataCache/
Binaries/
Build/
.vs/
*.sln
*.VC.db

# Unity
Library/
Temp/
Obj/
Logs/
UserSettings/
MemoryCaptures/
*.csproj
*.unityproj
*.sln
*.user

# Maya / ZBrush / MD / Substance Temp & Autosaves
autosave/
incrementalSave/
*.swatches
.mayaSwatches/
QuickSave/
*_autosave.*
*.spp.bak
```

---

## 2. AYON Multi-Machine Remote Execution Standard

AYON is the studio's mandatory **remote multi-machine DCC execution plane**, ensuring every workstation launches identical DCC versions, plugins, and paths.

### 2.1 Cross-Platform Roots & Anatomy

- **Roots**: Configure `work` and `publish` roots per platform (`windows`, `darwin`, `linux`) pointing directly into the local Perforce `lynmio-art` workspace.
- **OMC-Aligned Folder & Task Taxonomy**: Keep AYON folder types and task names aligned with Realm's canonical OMC v2.8 / naming standards (`docs/standards/naming-conventions.md`) so Phase 6 one-way connectors require zero ad-hoc translation:
  - Asset categories: `Character`, `Garment`, `Prop`, `Environment`, `Rig`
  - Core tasks: `sculpt`, `garment_sim`, `retopo_uv`, `rigging`, `lookdev_texture`, `animation`, `engine_integration`
- **Publish Immutability**: Published versions (`v001`, `v002`, ...) are strictly read-only. Fixes always produce a new version; never overwrite an existing publish in place.

### 2.2 Production Bundle Scope (Minimal Viable First)

Pin a single tested **Production Bundle** in AYON Server before onboarding machines:
- Core: `ayon-core`, `applications`, `perforce` (or version-control integration)
- DCC addons: `maya`, `zbrush`, `substancepainter`, plus custom Launcher app entry for **Marvelous Designer** (standardizing launch args & project working dir)
- Engine addons: `unreal`, `unity`

---

## 3. DCC Stack & Dual-Engine (UE5 + Unity) Handoff Matrix

Targeting **both UE5 and Unity** from the same **Maya / MD / ZBrush / SP** source assets requires a single master authoring convention plus clean per-engine export profiles — **never duplicate source `.mb` / `.zprj` / `.ztl` / `.spp` files per engine**.

### 3.1 Master Authoring & Coordinate/Scale Rules

| Stage | Authoring / Target Standard | Notes |
| :---- | :-------------------------- | :---- |
| **Master Authoring (Maya / MD / ZBrush)** | **Centimeters (`1 unit = 1 cm`), Y-up**, character facing `+Z`, pivot at `(0, 0, 0)` between feet | Single canonical scale across all 4 DCCs so MD garments fit Maya/ZBrush avatars with zero rescaling. |
| **Export → Unreal Engine 5** | **FBX (Binary 2020) or USD**, scale `1.0` (`cm`), Z-up conversion on export/import, left-handed | Validate skeleton root bone at origin (`root`), smooth groups & tangents/binormals exported cleanly. |
| **Export → Unity** | **FBX (Binary 2020) or USD**, Unity scale factor normalized to **Meters (`1 unit = 1 m`)**, Y-up, left-handed | Lock `Convert Units` / `Bake Axis Conversion` consistently in AYON/Unity import presets so characters always import at real-world height (e.g., `1.70 m`, never `170 m`). |

### 3.2 PBR Texture & Normal Map Dual-Engine Contract (Substance 3D Painter)

Author **one** `.spp` master file per asset and export two deterministic texture sets via locked SP Export Presets:

| Channel / Map | Master Authoring (SP) | UE5 Export Preset (`Lynmio_UE5_ORM`) | Unity Export Preset (`Lynmio_Unity_PBR`) | Color Space |
| :------------ | :-------------------- | :----------------------------------- | :--------------------------------------- | :---------- |
| **BaseColor / Albedo** | RGB (+ optional Alpha) | `T_<Asset>_BC` (RGB) | `T_<Asset>_Albedo` (RGBA if alpha cutout) | **sRGB** |
| **Normal** | Master baked in OpenGL (`+Y`) or DirectX (`-Y`) — pick one studio-wide (recommend **OpenGL `+Y`** master, flip G on UE5 preset) | `T_<Asset>_N` (**DirectX `-Y`**) | `T_<Asset>_Normal` (**OpenGL `+Y`**) | **Linear (Raw)** |
| **Packed PBR** | Individual Roughness / Metallic / AO channels in SP | `T_<Asset>_ORM` (`R`=AO, `G`=Roughness, `B`=Metallic) | `T_<Asset>_MaskMap` (`R`=Metallic, `G`=AO, `B`=Detail, `A`=Smoothness `1-Roughness`) | **Linear (Raw)** |
| **Emissive / Height** | Separate channels | `T_<Asset>_E` / `T_<Asset>_H` | `T_<Asset>_Emissive` / `T_<Asset>_Height` | Emissive: **sRGB**; Height: **Linear** |

### 3.3 Per-DCC Responsibilities

| Tool | Owned Source Format | Responsibilities & Handoff Output |
| :--- | :------------------ | :-------------------------------- |
| **ZBrush** | `.ztl` / `.zpr` | High-poly sculpt, silhouette/anatomy detail, decimated high-poly mesh & displacement maps for SP/Maya. |
| **Marvelous Designer** | `.zprj` / `.zpac` | Garment patterns, sewing, cloth simulation against canonical `cm` Maya bind-pose avatar; export quad/retopo-ready mesh (`.fbx`/`.abc`/`.usd`) + flat 2D pattern UVs to Maya/ZBrush/SP. |
| **Maya** | `.ma` / `.mb` | **Master assembly hub**: final retopology, clean non-overlapping UVs (single-tile or planned UDIMs), naming & freeze transforms, rigging/skinning, animation, and Pyblish-validated FBX/USD publish. |
| **Substance 3D Painter** | `.spp` | Baking (high-to-low), material authoring, and deterministic dual-engine texture export (`Lynmio_UE5_ORM` + `Lynmio_Unity_PBR`). |

### 3.4 Minimum Pyblish QC Checklist (Before Engine Load)

1. **Naming**: Meshes, joints, materials, and textures match studio prefix/suffix conventions (`SK_`/`SM_`, `M_`, `T_*_BC/N/ORM`).
2. **Transforms & Scale**: Frozen transforms (`Scale = 1,1,1`), pivot at origin, real-world `cm` height check.
3. **Geometry Hygiene**: No non-manifold geometry, no N-gons on deforming character/garment meshes, clean UV set (`map1`), zero unused shader nodes.
4. **Rig / Skin**: Root joint at `(0,0,0)`, normalized skin weights, max bone influences within engine budget (typically `<= 4` or `<= 8` per vertex).

---

## 4. Phased Rollout Plan (When Resumed)

1. **P4 Foundation**: Apply `p4 typemap` and `.p4ignore` on `p4d`, create `//lynmio-art`, `//lynmio-ue5`, `//lynmio-unity` streams, verify 2 remote machines sync cleanly.
2. **AYON Bundle & Roots**: Lock Production Bundle (Maya/ZBrush/SP/MD + UE5/Unity) and cross-platform Roots/Anatomy.
3. **Golden-Path Vertical Slice**: Run **1 character + garment asset** end-to-end across 2 remote machines (`ZBrush/MD → Maya → SP → AYON Publish → P4 → UE5 & Unity Load`).
4. **Phase 6 Realm × AYON One-Way Bridge**: Once paths & names are proven stable, deploy Windmill CE in `k8s-gitops` and connect Realm → AYON (one-way project/folder creation) and AYON → Realm (`POST /ext/workflows/instances/:id/signal` via `WORKFLOW_SERVICE_TOKEN`).
