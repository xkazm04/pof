//! The executor rules every Poof executor applies, ported from `@pof-std/engine-render3d`:
//! - `World`: the render world's batch rules (`world.ts`), with the part column of boundary version 2;
//! - `command_violation` and `Ledger`: the resource-batch rules (`resources.ts` `commandViolation`,
//!   `resourceLedger.ts`), in the same order, worded the same way;
//! - `plan_draw`: what a frame draws and how it is grouped (`drawPlan.ts` `planDraw`);
//! - `pack_instances`: the 72-byte per-instance layout the renderer uploads.
//!
//! Which rules are enforced where. With the TypeScript adapter (`engine-exec-wgpu`), the order of the resource-batch
//! refusals (`seq-gap`, then the first of `failed` and `unknown-id` in command order) is decided in TypeScript by the
//! shared `createResourceLedger().check` before a batch is encoded, so it is identical to every other executor by
//! construction. The kernel checks every batch again with `Ledger` here (the same rules in the same order), because it
//! must never trust its input for memory safety or consistency; with the adapter in front a refusal from here can only
//! be a disagreement between the two copies, and it reaches the caller as `failed` with this module's reason. A kernel
//! driven without that adapter gets the ordering rules from `Ledger` alone.
//!
//! No GPU and no WebAssembly dependency here, so all of it is tested natively. Nothing indexes by an input value
//! without a check.

use std::collections::{HashMap, HashSet};
use std::fmt;

use crate::codec::{Kind, Layout, MaterialCommand, MeshCommand, ResourceBatch, ResourceCommand, Target, TextureCommand, WorldBatch};
use crate::textures::{full_chain, level_bytes};

/// A refused world batch: `reason` and the index within its own section. Displays as `<reason>:<index>`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Refusal {
    pub reason: &'static str,
    pub index: usize,
}

impl fmt::Display for Refusal {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}:{}", self.reason, self.index)
    }
}

const INVALID_HANDLE: u32 = 0;

/// Live instances in dense rows 0..count-1. The caller owns handle allocation.
pub struct World {
    capacity: usize,
    revision: u32,
    handles: Vec<u32>,
    entity_ids: Vec<u32>,
    meshes: Vec<u32>,
    materials: Vec<u32>,
    parts: Vec<u32>,
    bounds_radii: Vec<f32>,
    transforms: Vec<f32>,
    row_of: HashMap<u32, usize>,
}

fn refuse<T>(reason: &'static str, index: usize) -> Result<T, Refusal> {
    Err(Refusal { reason, index })
}

/// The 16 floats of entry `i` of a transforms section, or zeros if the section is short (a decoded batch never is; a
/// hand-built one must not panic).
fn matrix(src: &[f32], i: usize) -> [f32; 16] {
    let mut m = [0.0f32; 16];
    if let Some(s) = i.checked_mul(16).and_then(|a| src.get(a..a.checked_add(16)?)) {
        m.copy_from_slice(s);
    }
    m
}

impl World {
    pub fn new(capacity: usize) -> Self {
        World {
            capacity,
            revision: 0,
            handles: Vec::new(),
            entity_ids: Vec::new(),
            meshes: Vec::new(),
            materials: Vec::new(),
            parts: Vec::new(),
            bounds_radii: Vec::new(),
            transforms: Vec::new(),
            row_of: HashMap::new(),
        }
    }

    /// 0 before the first batch.
    pub fn revision(&self) -> u32 {
        self.revision
    }

    pub fn count(&self) -> usize {
        self.handles.len()
    }

    pub fn handles(&self) -> &[u32] {
        &self.handles
    }

    pub fn entity_ids(&self) -> &[u32] {
        &self.entity_ids
    }

    pub fn meshes(&self) -> &[u32] {
        &self.meshes
    }

    pub fn materials(&self) -> &[u32] {
        &self.materials
    }

    pub fn parts(&self) -> &[u32] {
        &self.parts
    }

    /// Row `r`'s model matrix, column-major; zeros for a row that does not exist.
    pub fn transform(&self, r: usize) -> [f32; 16] {
        matrix(&self.transforms, r)
    }

    pub fn row_of(&self, handle: u32) -> Option<usize> {
        self.row_of.get(&handle).copied()
    }

    /// Bytes of the world's row arrays (allocated, so the capacity of each), for `resourceBytes.worldCpu`. The
    /// handle-to-row index is not counted, as in the TypeScript world. The rows grow with use, where the TypeScript
    /// world allocates for its capacity: compare `worldCpu` across executors only at the same fill.
    pub fn bytes(&self) -> usize {
        let rows = self.handles.capacity() + self.entity_ids.capacity() + self.meshes.capacity() + self.materials.capacity() + self.parts.capacity();
        rows * 4 + self.bounds_radii.capacity() * 4 + self.transforms.capacity() * 4
    }

    /// Applies one batch atomically: the whole batch is validated first and a refused batch changes nothing.
    /// Order: destroys, creates, transforms. Capacity is checked on the net count. A transform may name a handle
    /// created in the same batch; a handle destroyed in a batch may not be created ('duplicate-handle') or
    /// transformed ('stale-handle') in it; a create naming handle 0 is 'stale-handle'. Sections whose lengths
    /// disagree with the handle counts are 'malformed' (index 0), before anything else: a decoded batch never is,
    /// but a batch built by hand through this API can be.
    pub fn apply(&mut self, b: &WorldBatch) -> Result<u32, Refusal> {
        let c = b.create_handles.len();
        let well_formed = [b.create_entity_ids.len(), b.create_meshes.len(), b.create_materials.len(), b.create_parts.len(), b.create_bounds_radii.len()]
            .iter()
            .all(|n| *n == c)
            && Some(b.create_transforms.len()) == c.checked_mul(16)
            && Some(b.transform_transforms.len()) == b.transform_handles.len().checked_mul(16);
        if !well_formed {
            return refuse("malformed", 0);
        }
        if self.revision.checked_add(1) != Some(b.revision) {
            return refuse("revision-gap", 0);
        }
        let mut live: HashSet<u32> = self.row_of.keys().copied().collect();
        let mut destroyed: HashSet<u32> = HashSet::new();
        for (i, h) in b.destroy_handles.iter().enumerate() {
            if !live.remove(h) {
                return refuse("stale-handle", i);
            }
            destroyed.insert(*h);
        }
        for (i, h) in b.create_handles.iter().enumerate() {
            if *h == INVALID_HANDLE {
                return refuse("stale-handle", i);
            }
            if live.contains(h) || destroyed.contains(h) {
                return refuse("duplicate-handle", i);
            }
            if live.len() >= self.capacity {
                return refuse("capacity", i);
            }
            live.insert(*h);
        }
        for (i, h) in b.transform_handles.iter().enumerate() {
            if !live.contains(h) {
                return refuse("stale-handle", i);
            }
        }

        for h in &b.destroy_handles {
            if let Some(r) = self.row_of.remove(h) {
                self.handles.swap_remove(r);
                self.entity_ids.swap_remove(r);
                self.meshes.swap_remove(r);
                self.materials.swap_remove(r);
                self.parts.swap_remove(r);
                self.bounds_radii.swap_remove(r);
                let last = self.handles.len();
                if r != last {
                    self.transforms.copy_within(last * 16..last * 16 + 16, r * 16);
                    if let Some(moved) = self.handles.get(r) {
                        self.row_of.insert(*moved, r);
                    }
                }
                self.transforms.truncate(last * 16);
            }
        }
        for (i, h) in b.create_handles.iter().enumerate() {
            self.row_of.insert(*h, self.handles.len());
            self.handles.push(*h);
            self.entity_ids.push(b.create_entity_ids.get(i).copied().unwrap_or(0));
            self.meshes.push(b.create_meshes.get(i).copied().unwrap_or(0));
            self.materials.push(b.create_materials.get(i).copied().unwrap_or(0));
            self.parts.push(b.create_parts.get(i).copied().unwrap_or(0));
            self.bounds_radii.push(b.create_bounds_radii.get(i).copied().unwrap_or(0.0));
            self.transforms.extend_from_slice(&matrix(&b.create_transforms, i));
        }
        for (i, h) in b.transform_handles.iter().enumerate() {
            if let Some(r) = self.row_of.get(h).copied() {
                if let Some(dst) = self.transforms.get_mut(r * 16..r * 16 + 16) {
                    dst.copy_from_slice(&matrix(&b.transform_transforms, i));
                }
            }
        }
        self.revision = b.revision;
        Ok(self.revision)
    }
}

// ---- resource rules ----------------------------------------------------------------------------------------------------

/// An executor's own limits for `command_violation` (`CommandLimits`): its largest texture side and the texture
/// targets its device takes.
#[derive(Debug, Clone, PartialEq)]
pub struct Limits {
    pub max_texture_size: u32,
    pub texture_targets: Vec<Target>,
}

const ID_RULE: &str = "id must be an integer in 1..4294967295";

fn mesh_violation(c: &MeshCommand<'_>) -> Option<String> {
    let stride = c.layout.stride();
    if c.vertices.is_empty() || !c.vertices.len().is_multiple_of(stride) {
        return Some(format!("vertices must be a non-empty multiple of the {} stride {stride}", c.layout.name()));
    }
    if c.layout == Layout::Pms1 && !c.decode.iter().all(|v| v.is_finite()) {
        return Some("decode must be ten finite numbers on pms1".to_string());
    }
    if c.lods.is_empty() {
        return Some("a mesh needs at least one LOD".to_string());
    }
    let vertex_count = (c.vertices.len() / stride) as u64;
    let parts0 = c.lods[0].parts.len() / 2;
    for (k, lod) in c.lods.iter().enumerate() {
        // One index width per mesh on the wire, so "every LOD the same index width" holds by construction.
        if lod.parts.is_empty() {
            return Some(format!("LOD {k} needs at least one part"));
        }
        if k > 0 && lod.parts.len() / 2 != parts0 {
            return Some(format!("LOD {k} has {} parts, LOD 0 has {parts0}", lod.parts.len() / 2));
        }
        let n = u64::from(lod.index_count);
        for (p, pair) in lod.parts.chunks_exact(2).enumerate() {
            let (first, count) = (u64::from(pair[0]), u64::from(pair[1]));
            if first + count > n {
                return Some(format!("LOD {k} part {p} runs past its {n} indices"));
            }
            if count % 3 != 0 {
                return Some(format!("LOD {k} part {p} count {count} is not a multiple of 3"));
            }
        }
        for j in 0..lod.index_count as usize {
            let index = lod.index(c.wide, j).unwrap_or(u32::MAX);
            if u64::from(index) >= vertex_count {
                return Some(format!("LOD {k} index {index} at {j} is not below the vertex count {vertex_count}"));
            }
        }
    }
    None
}

fn texture_violation(c: &TextureCommand<'_>, limits: Option<&Limits>) -> Option<String> {
    if let Some(l) = limits {
        if !l.texture_targets.contains(&c.target) {
            return Some(format!("texture target {} is not supported by this executor", c.target.name()));
        }
    }
    if c.width < 1 || c.height < 1 {
        return Some("texture sides must be integers of at least 1".to_string());
    }
    if c.levels.is_empty() {
        return Some("a texture needs at least one level".to_string());
    }
    let chain = full_chain(c.width, c.height);
    if c.levels.len() as u64 > u64::from(chain) {
        return Some(format!("{} levels is more than the full chain of {chain}", c.levels.len()));
    }
    if c.target.block() && (!c.width.is_multiple_of(4) || !c.height.is_multiple_of(4)) {
        return Some("on a block target both sides must be multiples of 4".to_string());
    }
    if let Some(l) = limits {
        if c.width > l.max_texture_size || c.height > l.max_texture_size {
            return Some(format!("texture sides must be at most maxTextureSize {}", l.max_texture_size));
        }
    }
    for (level, data) in c.levels.iter().enumerate() {
        let want = level_bytes(c.target, c.width, c.height, level as u32);
        if data.len() as u64 != want {
            return Some(format!("level {level} is {} bytes, levelBytes says {want}", data.len()));
        }
    }
    None
}

/// Colour bytes, texture ids and enumerations are in range by construction once decoded; only the uv rule remains.
fn material_violation(c: &MaterialCommand) -> Option<String> {
    if !c.uv.iter().all(|v| v.is_finite()) {
        return Some("uv must be four finite numbers".to_string());
    }
    None
}

/// The rules every resource command must meet, worded and ordered as `commandViolation`. Answers the first broken
/// rule as `command <i>: <rule>`, or None when the command is valid. Without `limits` the target list and the side
/// limit are not checked, as in TypeScript.
pub fn command_violation(c: &ResourceCommand<'_>, i: usize, limits: Option<&Limits>) -> Option<String> {
    let broken = if c.id() == 0 {
        Some(ID_RULE.to_string())
    } else {
        match c {
            ResourceCommand::CreateMesh(m) => mesh_violation(m),
            ResourceCommand::CreateTexture(t) => texture_violation(t, limits),
            ResourceCommand::CreateMaterial(m) => material_violation(m),
            ResourceCommand::Release { .. } => None,
        }
    };
    broken.map(|b| format!("command {i}: {b}"))
}

/// The ids an executor holds, by kind.
#[derive(Debug, Clone, Default)]
pub struct Held {
    pub meshes: HashSet<u32>,
    pub materials: HashSet<u32>,
    pub textures: HashSet<u32>,
}

/// The resource-batch rules, as `createResourceLedger`: `seq` is the applied seq + 1 starting at 1 ('seq-gap'); each
/// command meets `command_violation` ('failed'); a release of an id not held at that point of the batch is
/// 'unknown-id'. The first broken rule in command order wins. `check` only reads; the caller applies, then `commit`s.
#[derive(Default)]
pub struct Ledger {
    applied: u32,
}

impl Ledger {
    pub fn new() -> Self {
        Ledger { applied: 0 }
    }

    pub fn seq(&self) -> u32 {
        self.applied
    }

    /// Err is (reason, detail).
    pub fn check(&self, b: &ResourceBatch<'_>, held: &Held, limits: Option<&Limits>) -> Result<(), (&'static str, String)> {
        let expected = u64::from(self.applied) + 1;
        if u64::from(b.seq) != expected {
            return Err(("seq-gap", format!("expected seq {expected}, got {}", b.seq)));
        }
        let mut shadow = held.clone();
        for (i, c) in b.commands.iter().enumerate() {
            if let Some(broken) = command_violation(c, i, limits) {
                return Err(("failed", broken));
            }
            match c {
                ResourceCommand::CreateMesh(m) => {
                    shadow.meshes.insert(m.id);
                }
                ResourceCommand::CreateTexture(t) => {
                    shadow.textures.insert(t.id);
                }
                ResourceCommand::CreateMaterial(m) => {
                    shadow.materials.insert(m.id);
                }
                ResourceCommand::Release { kind, id } => {
                    let set = match kind {
                        Kind::Mesh => &mut shadow.meshes,
                        Kind::Material => &mut shadow.materials,
                        Kind::Texture => &mut shadow.textures,
                    };
                    if !set.remove(id) {
                        return Err(("unknown-id", format!("release of {} {id}, which is not held", kind.name())));
                    }
                }
            }
        }
        Ok(())
    }

    pub fn commit(&mut self, b: &ResourceBatch<'_>) {
        self.applied = b.seq;
    }

    /// `commit` for a batch whose seq is all that is left of it (the renderer stages a batch and commits it later).
    pub fn commit_seq(&mut self, seq: u32) {
        self.applied = seq;
    }
}

/// The presence rule of a material (`materialReady`): true when every non-zero texture id it names is held.
pub fn material_ready(textures: &[u32], has_texture: impl Fn(u32) -> bool) -> bool {
    textures.iter().all(|t| *t == 0 || has_texture(*t))
}

// ---- the draw plan -------------------------------------------------------------------------------------------------------

/// What `plan_draw` needs of a held mesh: its LOD count and its part count.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MeshShape {
    pub lods: usize,
    pub parts: usize,
}

/// One draw call: `rows.len()` instances of part `part` of `mesh` at LOD `lod` with `material`; `first` is the group's
/// first instance index.
#[derive(Debug, Clone, PartialEq)]
pub struct DrawGroup {
    pub mesh: u32,
    pub lod: usize,
    pub part: usize,
    pub material: u32,
    pub first: usize,
    pub rows: Vec<usize>,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct DrawPlan {
    pub groups: Vec<DrawGroup>,
    /// Instances in the groups.
    pub instances: usize,
    /// Live rows the frame asked for that were not drawn: absent mesh or material, material not ready, or no such part.
    pub skipped: usize,
    /// Handles of the locked list that are not live.
    pub ignored: usize,
}

/// `planDraw`. With a locked list (`handles`, `lods`), draw exactly its live handles in its order, each at the list's
/// LOD for it; a handle that is not live is ignored and counted. Without one, every live row at LOD 0. A row is skipped
/// and counted when its mesh or material is absent (`mesh_of` / `material_of` answer None), when its material is not
/// ready (`material_of` answers Some(false)), or when it names a part its mesh does not have. A LOD past the mesh's last
/// draws the last. The rest are grouped by mesh, then LOD, then part, then material, first seen first at each level, one
/// draw call per group, rows in order within a group.
pub fn plan_draw(
    world: &World, draw: Option<(&[u32], &[u8])>, mesh_of: impl Fn(u32) -> Option<MeshShape>, material_of: impl Fn(u32) -> Option<bool>,
) -> DrawPlan {
    let mut plan = DrawPlan::default();
    let mut listed: Vec<(usize, usize)> = Vec::new();
    match draw {
        None => listed.extend((0..world.count()).map(|r| (r, 0))),
        Some((handles, lods)) => {
            for (i, h) in handles.iter().enumerate() {
                match world.row_of(*h) {
                    Some(r) => listed.push((r, usize::from(lods.get(i).copied().unwrap_or(0)))),
                    None => plan.ignored += 1,
                }
            }
        }
    }
    // First-seen rank at each level: a mesh among meshes, a LOD within its mesh, a part within its (mesh, LOD), a
    // material within its (mesh, LOD, part). Sorting groups by the four ranks gives planDraw's nested first-seen order.
    let mut mesh_rank: HashMap<u32, usize> = HashMap::new();
    let mut lod_rank: HashMap<(u32, usize), usize> = HashMap::new();
    let mut part_rank: HashMap<(u32, usize, usize), usize> = HashMap::new();
    let mut lod_count: HashMap<u32, usize> = HashMap::new();
    let mut part_count: HashMap<(u32, usize), usize> = HashMap::new();
    let mut material_count: HashMap<(u32, usize, usize), usize> = HashMap::new();
    let mut group_of: HashMap<(u32, usize, usize, u32), usize> = HashMap::new();
    let mut keyed: Vec<([usize; 4], DrawGroup)> = Vec::new();
    for (r, requested) in listed {
        let (Some(&mesh_id), Some(&material_id), Some(&part)) = (world.meshes.get(r), world.materials.get(r), world.parts.get(r)) else { continue };
        let shape = mesh_of(mesh_id);
        let ready = shape.and_then(|_| material_of(material_id));
        let part = part as usize;
        let (Some(shape), Some(true)) = (shape, ready) else {
            plan.skipped += 1;
            continue;
        };
        if part >= shape.parts {
            plan.skipped += 1;
            continue;
        }
        let lod = requested.min(shape.lods.saturating_sub(1));
        let key = (mesh_id, lod, part, material_id);
        if let Some(&g) = group_of.get(&key) {
            keyed[g].1.rows.push(r);
        } else {
            let next = mesh_rank.len();
            let m = *mesh_rank.entry(mesh_id).or_insert(next);
            let l = *lod_rank.entry((mesh_id, lod)).or_insert_with(|| bump(&mut lod_count, mesh_id));
            let p = *part_rank.entry((mesh_id, lod, part)).or_insert_with(|| bump(&mut part_count, (mesh_id, lod)));
            let t = bump(&mut material_count, (mesh_id, lod, part));
            group_of.insert(key, keyed.len());
            keyed.push(([m, l, p, t], DrawGroup { mesh: mesh_id, lod, part, material: material_id, first: 0, rows: vec![r] }));
        }
        plan.instances += 1;
    }
    keyed.sort_by_key(|(k, _)| *k);
    let mut first = 0;
    for (_, mut g) in keyed {
        g.first = first;
        first += g.rows.len();
        plan.groups.push(g);
    }
    plan
}

/// Answers the count stored under `k` and increments it.
fn bump<K: std::hash::Hash + Eq>(counts: &mut HashMap<K, usize>, k: K) -> usize {
    let n = counts.entry(k).or_insert(0);
    *n += 1;
    *n - 1
}

/// Bytes per instance: model matrix (16 f32), entity id (u32), the material's base colour (4 u8).
pub const INSTANCE_BYTES: usize = 72;

/// The bytes `instances` need in the instance buffer, or why the frame is refused: a locked list may repeat a handle,
/// so its length alone bounds the instances, and a buffer over `limit` (the device's `max_buffer_size`, or a lower
/// test limit) would be invalid. Computed in u64, so it cannot wrap.
pub fn instance_bytes(instances: usize, limit: u64) -> Result<u64, String> {
    let bytes = (instances as u64).saturating_mul(INSTANCE_BYTES as u64);
    if bytes > limit {
        return Err(format!("the frame's {instances} instances need {bytes} bytes, over the instance buffer limit of {limit} bytes"));
    }
    Ok(bytes)
}

/// Instances a growing instance buffer holds for `n`: at least 64 and a power of two, but never more than `limit`
/// bytes allow; then exactly `n` when `n` fits and the power of two does not. None when even `n` does not fit. Every
/// step is checked, so it never wraps.
pub fn instance_capacity(n: usize, limit: u64) -> Option<usize> {
    let fits = |c: usize| (c as u64).checked_mul(INSTANCE_BYTES as u64).is_some_and(|b| b <= limit);
    let doubled = n.max(1).checked_next_power_of_two().map(|c| c.max(64));
    match doubled {
        Some(c) if fits(c) => Some(c),
        _ if fits(n) => Some(n.max(1)),
        _ => None,
    }
}

/// Writes the plan's instances into `staging` in group order, each with `color_of(group.material)`; returns the bytes
/// written (0 if `staging` is short).
pub fn pack_instances(world: &World, plan: &DrawPlan, color_of: impl Fn(u32) -> [u8; 4], staging: &mut [u8]) -> usize {
    let total = plan.instances * INSTANCE_BYTES;
    if staging.len() < total {
        return 0;
    }
    for g in &plan.groups {
        let color = color_of(g.material);
        for (k, r) in g.rows.iter().enumerate() {
            let o = (g.first + k) * INSTANCE_BYTES;
            let Some(out) = staging.get_mut(o..o + INSTANCE_BYTES) else { return 0 };
            for (c, v) in world.transform(*r).iter().enumerate() {
                out[c * 4..c * 4 + 4].copy_from_slice(&v.to_le_bytes());
            }
            out[64..68].copy_from_slice(&world.entity_ids.get(*r).copied().unwrap_or(0).to_le_bytes());
            out[68..72].copy_from_slice(&color);
        }
    }
    total
}

/// The contract's viewport rule: a side of 0 or above the device's largest texture side is refused, never clamped.
/// The message is the TypeScript executors' (`viewportError`).
pub fn viewport_error(width: u32, height: u32, max_texture_size: u32) -> Option<String> {
    let ok = |n: u32| n >= 1 && n <= max_texture_size;
    if ok(width) && ok(height) {
        None
    } else {
        Some(format!("viewport {width}x{height} is outside 1..{max_texture_size}"))
    }
}
