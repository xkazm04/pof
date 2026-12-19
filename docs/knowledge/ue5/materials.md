# Materials: effect patterns, PBR defaults, master/instance workflow

Harvested from the legacy materials module (`src/components/modules/content/materials/**`) and the prompt builders
`src/lib/prompts/material-patterns.ts` and `src/lib/prompts/style-transfer.ts`. Sources are cited at commit `4c2bf1b4f`.
`CM/` = `src/components/modules/content/materials/`.

`src/lib/materials/surface-spec.ts` holds the per-surface metallic and roughness defaults that the configurator reads. It is
outside the legacy shell. `src/lib/material-cost-estimator.ts` holds the shader cost model. Read both files there; nothing here
copies them.

Tags: **[UE]** UE5-specific, **[N]** engine-neutral.

## Effect pattern catalogue

`CM/MaterialPatternCatalog/constants.ts`. Each entry gives the technique in one line. The catalogue held the full HLSL snippet for
each pattern.

| Pattern | Technique | Source |
|---|---|---|
| Water [UE] | Two scrolling normal maps lerped at 0.5. Shore opacity `saturate((SceneDepth − PixelDepth) / ShoreDistance)`. Refraction offset driven by normal strength. Caustics from a texture panned in world space. Foam at the shore edge. | `:23-38` |
| Fire / embers [N] | Noise scrolled vertically (`UV.y − Time·ScrollSpeed`). Shape lerps red to yellow. A second noise distorts the UVs. Flicker `1 + 0.3·sin(Time·FlickerRate)`. Emissive = colour × shape × flicker × intensity. | `:39-55` |
| Dissolve [UE] | `OpacityMask = step(DissolveAmount, noise)` with the amount animated 0 → 1. Edge glow `Mask·(1 − smoothstep(A, A + EdgeWidth, noise))` feeds emissive. | `:56-72` |
| Hologram [UE] | Scanlines `step(0.5, frac(WorldPos.Z·LineFreq + Time·ScanSpeed))`. Fresnel rim `pow(1 − saturate(N·V), FresnelExp)`. Glitch jitter `frac(sin(Time·43758.5453))·GlitchAmt` into WorldPositionOffset. A small RGB offset fakes chromatic aberration. | `:73-90` |
| Force field [UE] | Fresnel exponent 3. Hex texture × 0.3. Impact ring from the distance to a world-space HitPoint (smoothstep band R .. R+0.1 .. R+0.3). Soft intersection `1 − saturate((SceneDepth − PixelDepth) / SoftDist)`. Opacity is the saturated sum. | `:91-111` |
| Glass / crystal [UE] | Translucent. Metallic 0, Specular 0.95, Roughness `lerp(0.02, 0.4, FrostMask)`. Refraction samples SceneColor offset by `Normal.xy·Strength`, with the tint multiplied on top. | `:112-129` |
| Ice / frost [UE] | Subsurface model, SubsurfaceColor (0.4, 0.7, 1.0). Crack normal at UV×2 and crystal normal at UV×8, combined with `BlendAngleCorrected`. Frost mask drives Roughness 0.1 → 0.8 and BaseColor toward (0.9, 0.95, 1.0). | `:130-148` |
| Lava [N] | Crust noise panned at (0.02, 0.01) per second. `smoothstep(Th, Th + 0.1)` crust mask. Temperature lerps deep red to bright yellow. Emissive shows through the cracks. Roughness 0.2 on lava, 0.9 on crust. Heat haze through refraction. | `:149-167` |

Matching Blender shader scripts existed for water (waveScale 8.0), fire (intensity 5.0) and dissolve (`:16-20`).

## Generated C++ shape for a pattern

From `src/lib/prompts/material-patterns.ts:35-67`:

1. **[UE]** A Material Parameter Collection, or a C++ helper, that exposes every dynamic parameter (Time, Intensity, colours) as
   `UPROPERTY(EditAnywhere, BlueprintReadWrite)`.
2. **[UE]** A `U<Name>MaterialHelper : UBlueprintFunctionLibrary` with two functions, both
   `UFUNCTION(BlueprintCallable, Category = "Materials|<Name>")`:
   - `SetupMaterial(UMeshComponent*)` creates and assigns the MID.
   - `UpdateParameters(UMaterialInstanceDynamic*, DeltaTime)` animates the time-based parameters.
3. **[UE]** Editor setup steps: the node graph that mirrors the HLSL, the material domain and blend mode, and the texture slots.
4. **[UE]** Optionally, a `U<Name>MaterialComponent : UActorComponent` that applies the material and ticks its parameters per
   instance.
5. **[UE]** Use `UMaterialInstanceDynamic` for runtime changes. Reference the base material with `TSoftObjectPtr<UMaterialInterface>`.
   Use MPCs for globals. Group UPROPERTYs by Category for a clean Details panel.

## Shading model and parameter defaults

6. **[UE] Shading model per surface** (`src/lib/prompts/style-transfer.ts:6-15`):
   - metal: Default Lit
   - cloth: Cloth or Subsurface
   - skin: Subsurface Profile
   - glass and water: Default Lit, Translucent
   - emissive: Unlit, or Lit with emissive
   - foliage: Two Sided Foliage or Subsurface
   - stone: Default Lit
7. **[N] Parameter ranges:** Roughness 0-1, Metallic 0-1, Emissive 0-20, Subsurface 0-1, Parallax depth 0-0.2, Opacity 0-1.
   (`style-transfer.ts:24-29`)
8. **[N] Base defaults** (`CM/MaterialParameterConfigurator/constants.ts:34-49`):
   - Roughness 0.5, Metallic 0, Opacity 1.
   - IOR 1.5, range 1-2.5, for glass and water only.
   - Emissive intensity 5, range 0-20.
   - SSS radius 1.2, range 0.1-5, for skin, cloth and foliage.
   - Parallax depth 0.05, range 0.01-0.2, for stone.
9. **[N] Reference IOR values:** air ≈ 1, water ≈ 1.33, glass ≈ 1.5, diamond ≈ 2.4. (`constants.ts:41-42`)
10. **[N] Specular tint and ORM.** Metals reflect their own tint; plastics reflect white. ORM packs occlusion, roughness and
    metallic into R, G and B to save samplers. (`constants.ts:60,62`)

## Cost and workflow

11. **[UE] Feature costs** (`CM/MaterialParameterConfigurator/constants.ts:22-29`):
    - Parallax occlusion is expensive, so keep it to hero stones.
    - Refraction costs more than plain translucency.
    - Tessellation is the heaviest option. On 5.4+, Nanite displacement covers most of what it was used for.
12. **[UE] Shader budget.** Stop hard at 16 samplers and warn at 13. Warn when the instruction cost passes 2.5 × the metal baseline.
    (`CM/MaterialBudgetBar.tsx:18-22,40-60`; the model is in `src/lib/material-cost-estimator.ts:53-57`)
13. **[UE] Prefer Material Instances to new masters for per-object variation**, because they avoid shader recompiles.
    (`CM/MaterialParameterConfigurator/index.tsx:179`)
14. **[UE] Workflow order.** Build the master material first. Material Instances, dynamic MIDs and shared MPCs all depend on it.
    Post-process is a separate track. (`CM/MaterialLayerGraph.tsx:18-21,33-37`)
15. **[UE] Pick a real parent from the project.** A master is a material with `parentMaterial === null` in the bridge manifest.
    Rank masters by how many instances they have. An instance may only override parameters the master reports (Scalar, Vector,
    Texture, StaticSwitch). Never invent defaults. (`CM/MaterialParameterConfigurator/liveParent.ts:16-23,49-58`)
16. **[N] Slider range for a parent's scalar.** The range must contain the default and have positive width. Otherwise fall back to
    0..1, or to 2 × |default|. Step = range / 100, rounded to 6 significant digits so float noise doesn't print.
    (`liveParent.ts:30-43`)

## Style transfer output contract

From `src/lib/prompts/style-transfer.ts:65-120`:

17. **[UE]** Create one master, `M_StyleTransfer_<Surface>_Master`. Expose every analysed value as a Scalar or Vector parameter and
    every optional feature as a Static Switch. Texture inputs are BaseColor, Normal, Roughness and any maps the surface needs.
    Domain and blend mode follow the surface. (`:86-92`)
18. **[UE]** Add a function library with `static UMaterialInstanceDynamic* CreateStyleMaterial(UMeshComponent*)`, plus a component
    that holds one UPROPERTY per parameter and pushes each change to the MID. (`:94-104`)
19. **[N] Palette roles.** The dominant colour becomes the base tint. The brightest or most saturated colour becomes emissive. Warm
    tones go to subsurface. Put shared colours in an MPC. (`:106-111`)
20. **[UE]** Animate scroll and flicker in a Custom HLSL node that takes a Time input. Use the UPROPERTY categories
    "Material|Surface", "Material|Color" and "Material|Features", with ClampMin and ClampMax set to the parameter ranges.
    (`:113-120`)
21. **[N] Present analysed values as starting points.** The analysis reads only the text description, not the image, so its numbers
    are not measurements. (`:65-70`)
22. **[N] Reference looks** (`CM/MaterialStyleTransfer/constants.ts:37-43`):
    - Hades fire: scrolling noise with an emissive ramp.
    - Elden Ring stone: parallax, moss, and roughness that varies.
    - Hollow Knight glow: rim light plus SSS.
    - Dark Souls armour: scratched roughness, with metallic lowered where it is weathered.
    - Zelda water: animated normals, colour shifting with depth, foam at the edges.
