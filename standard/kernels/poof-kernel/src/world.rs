//! The executor rules every Poof executor applies, ported from `@pof-std/engine-render3d`:
//! - `World`: the render world's batch rules (`world.ts`);
//! - `Ledger`: the resource-batch rules (`resourceLedger.ts`);
//! - `plan_draw`: what a frame draws and how it is grouped (`drawPlan.ts`);
//! - `pack_instances`: the 72-byte per-instance layout the renderer uploads.
//!
//! No GPU and no WebAssembly dependency here, so all of it is tested natively. Nothing indexes by an input value
//! without a check.

use std::collections::{HashMap, HashSet};
use std::fmt;

use crate::codec::{ResourceBatch, ResourceCommand, WorldBatch};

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
    bounds_radii: Vec<f32>,
    transforms: Vec<f32>,
    row_of: HashMap<u32, usize>,
}

fn refuse<T>(reason: &'static str, index: usize) -> Result<T, Refusal> {
    Err(Refusal { reason, index })
}

/// The 16 floats of entry `i` of a transforms section, or zeros if the section is short (a decoded
/// batch never is; a hand-built one must not panic).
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

    /// Row `r`'s model matrix, column-major; zeros for a row that does not exist.
    pub fn transform(&self, r: usize) -> [f32; 16] {
        matrix(&self.transforms, r)
    }

    pub fn row_of(&self, handle: u32) -> Option<usize> {
        self.row_of.get(&handle).copied()
    }

    /// Bytes of the world's row arrays (allocated, so the capacity of each), for `resourceBytes.worldCpu`. The
    /// handle-to-row index is not counted, as in the TypeScript world.
    pub fn bytes(&self) -> usize {
        let rows = self.handles.capacity() + self.entity_ids.capacity() + self.meshes.capacity() + self.materials.capacity();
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
        let well_formed = [b.create_entity_ids.len(), b.create_meshes.len(), b.create_materials.len(), b.create_bounds_radii.len()]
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

/// The resource-batch rules, as `resourceLedger.ts`: `seq` is the applied seq + 1 starting at 1 ('seq-gap'); each
/// command meets `command_violation` ('failed'); a release of an id not held at that point of the batch is
/// 'unknown-id'. The first broken rule in command order wins. `check` only reads; the caller applies, then
/// `commit`s.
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
    pub fn check(&self, b: &ResourceBatch, held_meshes: &[u32], held_materials: &[u32]) -> Result<(), (&'static str, String)> {
        let expected = self.applied.wrapping_add(1);
        if b.seq != expected {
            return Err(("seq-gap", format!("expected seq {expected}, got {}", b.seq)));
        }
        let mut meshes: HashSet<u32> = held_meshes.iter().copied().collect();
        let mut materials: HashSet<u32> = held_materials.iter().copied().collect();
        for (i, c) in b.commands.iter().enumerate() {
            if let Some(broken) = command_violation(c, i) {
                return Err(("failed", broken));
            }
            match c {
                ResourceCommand::CreateMesh { id, .. } => {
                    meshes.insert(*id);
                }
                ResourceCommand::CreateMaterial { id, .. } => {
                    materials.insert(*id);
                }
                ResourceCommand::Release { mesh, id } => {
                    let held = if *mesh { &mut meshes } else { &mut materials };
                    if !held.remove(id) {
                        let kind = if *mesh { "mesh" } else { "material" };
                        return Err(("unknown-id", format!("release of {kind} {id}, which is not held")));
                    }
                }
            }
        }
        Ok(())
    }

    pub fn commit(&mut self, b: &ResourceBatch) {
        self.applied = b.seq;
    }
}

/// The rules every resource command must meet, worded as `commandViolation` in `resources.ts`: a mesh's positions
/// are a non-empty multiple of 3, its indices a multiple of 3, and every index is below its vertex count. A
/// material's colour is four u8 by construction, so it always meets the 0..255 rule. None when the command is valid.
pub fn command_violation(c: &ResourceCommand, i: usize) -> Option<String> {
    let ResourceCommand::CreateMesh { positions, indices, .. } = c else { return None };
    if positions.is_empty() || positions.len() % 3 != 0 {
        return Some(format!("command {i}: positions must be a non-empty multiple of 3"));
    }
    if indices.len() % 3 != 0 {
        return Some(format!("command {i}: indices must be a multiple of 3"));
    }
    let vertices = positions.len() / 3;
    for (k, idx) in indices.iter().enumerate() {
        if usize::try_from(*idx).map_or(true, |v| v >= vertices) {
            return Some(format!("command {i}: index {idx} at {k} is not below the vertex count {vertices}"));
        }
    }
    None
}

/// One draw call: `rows.len()` instances of `mesh` in `color`; `first` is the group's first instance index.
#[derive(Debug, Clone, PartialEq)]
pub struct DrawGroup {
    pub mesh: u32,
    pub material: u32,
    pub color: [u8; 4],
    pub first: usize,
    pub rows: Vec<usize>,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct DrawPlan {
    pub groups: Vec<DrawGroup>,
    pub instances: usize,
    pub skipped: usize,
}

/// With a locked list, exactly its live handles in its order (a handle that is not live is ignored and not
/// counted); without one, every live row. A row whose mesh or material is absent is skipped and counted. The rest
/// are grouped by mesh, then material, first seen first; one draw call per group.
pub fn plan_draw(
    world: &World, draw: Option<&[u32]>, has_mesh: impl Fn(u32) -> bool, color_of: impl Fn(u32) -> Option<[u8; 4]>,
) -> DrawPlan {
    let rows: Vec<usize> = match draw {
        None => (0..world.count()).collect(),
        Some(list) => list.iter().filter_map(|h| world.row_of(*h)).collect(),
    };
    let mut mesh_order: Vec<(u32, Vec<DrawGroup>)> = Vec::new();
    let mut plan = DrawPlan::default();
    for r in rows {
        let (Some(&mesh), Some(&material)) = (world.meshes.get(r), world.materials.get(r)) else { continue };
        let color = if has_mesh(mesh) { color_of(material) } else { None };
        let Some(color) = color else {
            plan.skipped += 1;
            continue;
        };
        let at = match mesh_order.iter().position(|(m, _)| *m == mesh) {
            Some(at) => at,
            None => {
                mesh_order.push((mesh, Vec::new()));
                mesh_order.len() - 1
            }
        };
        if let Some((_, groups)) = mesh_order.get_mut(at) {
            match groups.iter_mut().find(|g| g.material == material) {
                Some(g) => g.rows.push(r),
                None => groups.push(DrawGroup { mesh, material, color, first: 0, rows: vec![r] }),
            }
        }
        plan.instances += 1;
    }
    let mut first = 0;
    for (_, groups) in mesh_order {
        for mut g in groups {
            g.first = first;
            first += g.rows.len();
            plan.groups.push(g);
        }
    }
    plan
}

/// Bytes per instance: model matrix (16 f32), entity id (u32), colour (4 u8).
pub const INSTANCE_BYTES: usize = 72;

/// Writes the plan's instances into `staging` in group order; returns the bytes written (0 if `staging` is short).
pub fn pack_instances(world: &World, plan: &DrawPlan, staging: &mut [u8]) -> usize {
    let total = plan.instances * INSTANCE_BYTES;
    if staging.len() < total {
        return 0;
    }
    for g in &plan.groups {
        for (k, r) in g.rows.iter().enumerate() {
            let o = (g.first + k) * INSTANCE_BYTES;
            let Some(out) = staging.get_mut(o..o + INSTANCE_BYTES) else { return 0 };
            for (c, v) in world.transform(*r).iter().enumerate() {
                out[c * 4..c * 4 + 4].copy_from_slice(&v.to_le_bytes());
            }
            out[64..68].copy_from_slice(&world.entity_ids.get(*r).copied().unwrap_or(0).to_le_bytes());
            out[68..72].copy_from_slice(&g.color);
        }
    }
    total
}

/// out = a * b, column-major 4x4.
pub fn mul(a: &[f32; 16], b: &[f32; 16]) -> [f32; 16] {
    let mut out = [0.0f32; 16];
    for c in 0..4 {
        for r in 0..4 {
            out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
        }
    }
    out
}
