# UI and HUD: menu flow, HUD theme, health bars, damage numbers, inventory

Harvested from the legacy UI/HUD module (`src/components/modules/content/ui-hud/**`) and the prompt builders
`src/lib/prompts/menu-flow.ts`, `src/lib/prompts/hud-theme.ts` and `src/lib/prompts/inventory.ts`. Sources are cited at commit
`4c2bf1b4f`. `CU/` = `src/components/modules/content/ui-hud/`.

The legacy UI/HUD module had no rules for safe-zone percentages or contrast ratios.

Tags: **[UE]** UE5-specific, **[N]** engine-neutral.

## Menu flow architecture (`src/lib/prompts/menu-flow.ts`)

1. **[UE] Who owns each screen.** Main menu, settings, loading and splash belong to the GameInstance. Pause, HUD, popup and custom
   screens belong to the PlayerController. (`:6-15`)
2. **[UE] One class per screen.** Each screen is its own `UUserWidget` subclass named `U<Identifier>Widget` and derived from a shared
   `UMenuScreenBase`. The identifier is the screen name with non-alphanumerics removed. `EMenuScreenType` has one entry per screen.
   (`:33-35,85-89,124-139`)
3. **[UE] A stack-based navigation controller.** `UMenuNavigationController` is a `UGameInstanceSubsystem`, or a component on the
   PlayerController when the scope is per player. It provides:
   - `PushScreen`, `PopScreen` and `PopToRoot`
   - `OnScreenPushed` and `OnScreenPopped` delegates
   - switching the input mode
   - managing Z-order

   (`:112-119`)
4. **[UE] Screen widget duties.** Use `UPROPERTY(meta=(BindWidget))` for children. Play enter and exit with `UWidgetAnimation`. Map
   Escape to back. Do setup and teardown in `NativeConstruct` and `NativeDestruct`. (`:124-135,149-151`)
5. **[UE] Transition animations.** Push plays enter on the new screen and exit on the old one. Pop plays exit on the current screen
   and re-enter on the screen it reveals. A loading screen blocks input until loading is done. The pause menu calls
   `SetGamePaused`. (`:142-146`)
6. **[UE] Input modes.** Menus use `FInputModeUIOnly`; HUD overlays use `FInputModeGameAndUI`. Reference screen classes with
   `TSoftClassPtr` (or `TSubclassOf<UMenuScreenBase>`) so that startup does not hard-load every menu. (`:150-154`)

## Menu flow lint (`CU/MenuFlowDiagram/menuFlowLint.ts`)

7. **[UE] Error: invalid identifier.** An identifier that is empty or starts with a digit cannot be a UENUM entry. (`:37-44,106-112`)
8. **[UE] Error: engine class shadowing.** An identifier of `user`, `panel` or `content` would shadow the engine UMG classes
   `UUserWidget`, `UPanelWidget` and `UContentWidget`. (`:33-39`)
9. **[UE] Error: duplicates that differ only in case.** Windows file names ignore case, so `UFooWidget.h` and `UfooWidget.h` are the
   same file. (`:101-125`)
10. **[N] Warning: unreachable screen.** The root is the first splash screen, otherwise the first main menu, otherwise the first
    screen. A bidirectional link counts in both directions. (`:47-50,80-95,127-138`)
11. **[N] Warning: trigger names no widget.** A transition trigger must name a widget on its source screen. The fallback trigger is
    "Button Click". (`:28-29,140-150`)
12. **[N] Errors block export. Each lint has an automatic fix.** (`:155-208`)
    - Duplicates are renamed `name 2`, `name 3`, and so on.
    - Names that start with a digit get the prefix "Screen ".
    - An unreachable screen is linked from the root through the root's first unused widget.

## Applying a HUD theme (`src/lib/prompts/hud-theme.ts`)

13. **[UE] Apply only the diff.** Set exactly the UPROPERTY defaults that changed since the last successful apply, widget by widget,
    and leave every other property alone. (`:6-10,17,41-55`)
    - If the class sets the value in its constructor, update that assignment.
    - Declare a `UPROPERTY(EditAnywhere, BlueprintReadWrite, Category=...)` only if the property is missing.
    - Build afterwards to check.

## HUD theme defaults (`CU/HudThemeEditor/themeSchema.ts`)

14. **[UE] Themed widgets.** Three widgets carry the theme: `ARPGHUDWidget`, `EnemyHealthBarWidget` and `DamageNumberWidget`. Their
    categories are "HUD|Health", "HUD|Mana", "EnemyHP", "EnemyHP|Fade" and "DamageNumbers|Font/Animation/Colors". (`:17,87-93`)
15. **[N] Player bars.** (`:104-110`)
    - Healthy colour (0.1, 0.8, 0.1); low-health colour (0.9, 0.1, 0.1); mana colour (0.2, 0.3, 1.0).
    - LowHealthThreshold 0.25, range 0.05-0.75.
    - Pulse speed 2.0 Hz, range 0.5-6.
16. **[N] Enemy bar.** (`:111-119`)
    - Colour (0.8, 0.1, 0.1).
    - BarInterpSpeed 10 per second, range 1-30.
    - FadeIn 0.2 s, range 0.05-1.
    - FadeOut 0.5 s, range 0.1-2.
    - FadeOutDelay 3.0 s, range 0.5-10.
17. **[N] Damage element colours.** Physical (1, 1, 1), Fire (1, 0.3, 0.1), Ice (0.3, 0.6, 1), Lightning (1, 1, 0.2),
    Heal (0.2, 1, 0.3). (`:95-101`)
18. **[N] Damage number type and motion.** (`:124-133`)
    - Font: normal 18 pt (range 10-32), crit 26 pt (range 16-48).
    - FloatDistance 80 px (20-200), HorizontalSpread 30 px (0-80), lifetime 1.0 s (0.3-3).
19. **[UE] Float literals need a decimal point.** Write `18.0f`, never `18f`. Write colours as `FLinearColor(r, g, b, a)`. A header
    import accepts only registered UPROPERTY names, clamps each value to its range and rejects duplicate declarations.
    (`themeSchema.ts:173-189`, `CU/HudThemeEditor/helpers.ts:212-233`)

## Health bar behaviour

20. **[UE] Enemy bar fade state machine.** (`CU/EnemyHealthBarFSM.tsx:33-55`)
    - Hidden (alpha 0) goes to FadingIn (0.2 s) when the enemy takes damage.
    - FadingIn goes to Visible.
    - Visible goes to FadingOut (0.5 s) after 3.0 s without damage.
    - FadingOut goes back to Hidden.
    - Damage during FadingOut or Visible restarts FadingIn.
    - `HideForDeath()` goes to Hidden from any state.
21. **[UE] Low-health pulse.** (`CU/LowHealthPulse/useLowHealthPulse.ts:46-47,72-81`)
    - The pulse is active while 0 < health < threshold.
    - alpha = (sin(PulseTime · PulseSpeed · 2π) + 1) · 0.5.
    - The colour lerps between LowHealthColor × 0.35 and LowHealthColor.
    - When the pulse stops, its phase resets to 0.

## Damage numbers

22. **[UE] Text formats.** Heal `"+%.0f"`, crit `"CRIT! %.0f"`, normal `"%.0f"`.
    (`CU/DamageNumberPhysicsSimulator/simulation.ts:72`)
23. **[N] Fade.** Full opacity for the first 40 % of the lifetime, then linear to 0. (`CU/DamageNumberPalette.tsx:166`)
24. **[N] Physics defaults.** (`CU/DamageNumberPhysicsSimulator/constants.ts:47-63`, `simulation.ts:152-154`)
    - Gravity 200, collision radius 20, stack window 150 ms, trail length 4.
    - A crit bursts to 1.5× scale.
    - Merge mode grows the number by +0.1 per merged hit, up to 2×.
25. **[N] Launch velocity by motion mode.** (`simulation.ts:49-68`)
    - linear: vy = −float / life
    - gravity: vy = −2 · float / life, vx = 2 · spread
    - fountain: vy = −2.5 · float / life, vx = ±1.5 · spread
    - directional: a ±72° cone at 1.5× speed
26. **[N] Genre presets.** (`constants.ts:75-95`)

    | Preset | Mode | Behaviour | DPS | Hits/s | Targets | Crit | Float | Life |
    |---|---|---|---|---|---|---|---|---|
    | UE5 default | linear | – | 500 | 3 | 1 | 15 % | – | – |
    | Diablo | fountain | avoid, accumulate 200 ms | 2000 | 8 | 3 | 25 % | 100 | 1.2 s |
    | Souls-like | gravity 250 | trail 3 | 800 | 1.5 | 1 | 10 % | 60 | 0.8 s |
    | AoE stress | directional | merge 100 ms | 5000 | 12 | 5 | 30 % | – | 1.5 s |
27. **[N] Clutter score.** (`simulation.ts:182,222-245`, `CU/DamageNumberPhysicsSimulator/ClutterBadge.tsx:7-11`)
    - Score = 60 · min(visible / 8, 1) + 40 · min(overlapping pairs / 5, 1).
    - Only numbers with opacity above 0.3 count.
    - Bands: Clear below 30, Busy below 60, Cluttered at 60 and above.
    - The score is averaged over 60 frames, about 1 s.

## Inventory UI (`src/lib/prompts/inventory.ts`)

28. **[N] Default config.** (`:64-73`)
    - Grid of 6 × 4.
    - Stackable, with a max stack of 99.
    - Rarities Common, Uncommon, Rare, Epic, Legendary, each with its own border colour or glow.
    - Default interactions: drag-drop, right-click use and shift-click split.
    - Optional interactions: double-click equip and ctrl-click move between inventory and stash.
29. **[N] Equipment slots.** There are 12: Head, Chest, Legs, Hands, Feet, WeaponLeft, WeaponRight, Ring1, Ring2, Amulet, Belt and
    Cape. The first 9 are on by default. The equipment panel arranges them around a character silhouette. (`:41-54,127`)
30. **[N] Item categories.** Weapon, armor, consumable and quest are on by default; material and gem/socket are optional. The
    designer allows grids from 2-12 columns by 2-8 rows. (`:32-39`, `CU/InventoryGridDesigner/GridSection.tsx:28-30`)
31. **[UE] Widget set** (`:141-181`). Put it under `Source/<Module>/UI/Inventory/`.
    - `UInventoryGridWidget`: a `UUniformGridPanel` of slot widgets. It binds to `UARPGInventoryComponent` with `TWeakObjectPtr`
      and rebuilds the slots in `Refresh()`.
    - `UInventorySlotWidget`: a `UImage` for the icon, a `UTextBlock` for the stack count and a `UBorder` in the rarity colour.
      Drag and drop uses `NativeOnDragDetected`, `NativeOnDrop` and `NativeOnDragEnter/Leave`. Right-click goes through
      `NativeOnMouseButtonDown`.
    - `UEquipmentPanelWidget`: named slots matching `EEquipmentSlot`.
    - `UInventoryScreenWidget`: toggled with the `I` key. It also handles shift-click split (with a quantity popup) and ctrl-click
      quick-move.
    - `UItemTooltipWidget`: shows the name in its rarity colour, plus stats and affixes. It sits by the cursor and is clamped to
      the viewport.
32. **[UE] Integration and practice.** (`:169-181`)
    - Read item data through `UARPGInventoryComponent` (Add, Remove, Move, Swap), `UARPGItemInstance` (definition, stack,
      affixes) and `UARPGItemDefinition`.
    - Equipping goes through the GAS effect flow.
    - Subscribe to the inventory delegates so the UI refreshes on its own.
    - Load icons asynchronously with `TSoftObjectPtr<UTexture2D>`.
    - Use `FSlateStyleSet`, or a data-driven table, for rarity colours.
