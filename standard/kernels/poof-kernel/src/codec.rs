//! Decoders of the three little-endian binary layouts of boundary version 2 of `@pof-std/engine-render3d`: `PWC2`
//! (`changes.ts`), `PRS2` (`resources.ts`) and `PFR2` (`frame.ts`). Every read is checked and every size is computed in
//! u64, so no input can panic or overflow: a bad buffer is an `Err`, never an abort of the WebAssembly instance.
//!
//! Each decoder gives the same refusal as its TypeScript twin, checked in the same order: wrong magic, a buffer too
//! short (`truncated`), a length that disagrees with the counts, a non-zero reserved word or padding byte, an unknown
//! frame flag or debug role, an unknown resource op, release kind, mesh layout, index width, texture target or
//! enumeration value. One batch therefore has exactly one encoding.
//!
//! The world and frame results are owned copies (they are small). A resource batch borrows its large arrays (vertex
//! bytes, index bytes, texture levels) from the input, so the decoder copies none of them: the kernel uploads them from
//! the bytes the adapter handed over. What wgpu copies inside WebAssembly memory on the way to the GPU (on WebGL2, a
//! staging copy of every upload) is counted separately, as `lastBatchStagedBytes` (see `render.rs`).

use std::fmt;

pub const BATCH_MAGIC: u32 = 0x3243_5750; // 'P','W','C','2'
pub const RESOURCES_MAGIC: u32 = 0x3253_5250; // 'P','R','S','2'
pub const FRAME_MAGIC: u32 = 0x3252_4650; // 'P','F','R','2'
/// The boundary version this kernel was built for: `BOUNDARY_VERSION` of `@pof-std/engine-render3d`.
pub const BOUNDARY_VERSION: u32 = 2;

const BATCH_HEADER: u64 = 24;
const RESOURCES_HEADER: usize = 12;
const FRAME_FIXED: usize = 28 + 128;
const FLAG_RESET: u32 = 1;
const FLAG_DRAW: u32 = 2;
const ROLE_SHIFT: u32 = 2;
const ROLE_MASK: u32 = 7 << ROLE_SHIFT;
const KNOWN_FLAGS: u32 = FLAG_RESET | FLAG_DRAW | ROLE_MASK;
/// Texture roles, in `TEXTURE_ROLES` order.
pub const ROLES: usize = 5;
pub const ROLE_NAMES: [&str; ROLES] = ["baseColor", "normal", "orm", "emissive", "light"];
/// createMesh after op and id: layout, vertex byte length, index width, LOD count, then 10 f32 of decode.
const MESH_FIXED: usize = 16 + 40;
/// createMaterial after op and id: four colour bytes, five texture ids, four uv f32, four enumeration bytes.
const MATERIAL_BYTES: usize = 4 + 20 + 16 + 4;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DecodeError {
    BadMagic,
    Truncated,
    BadLength,
    BadReserved,
    BadFlags,
    BadOp,
    BadKind,
    BadLayout,
    BadIndexWidth,
    BadTarget,
    BadEnum,
}

impl fmt::Display for DecodeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            DecodeError::BadMagic => "bad-magic",
            DecodeError::Truncated => "truncated",
            DecodeError::BadLength => "bad-length",
            DecodeError::BadReserved => "bad-reserved",
            DecodeError::BadFlags => "bad-flags",
            DecodeError::BadOp => "bad-op",
            DecodeError::BadKind => "bad-kind",
            DecodeError::BadLayout => "bad-layout",
            DecodeError::BadIndexWidth => "bad-index-width",
            DecodeError::BadTarget => "bad-target",
            DecodeError::BadEnum => "bad-enum",
        })
    }
}

/// n rounded up to a multiple of 4, in u64 so a u32 count cannot wrap.
const fn pad4(n: u64) -> u64 {
    n.div_ceil(4) * 4
}

/// A checked little-endian reader over a byte slice.
struct Reader<'a> {
    buf: &'a [u8],
    at: usize,
}

impl<'a> Reader<'a> {
    fn new(buf: &'a [u8]) -> Self {
        Reader { buf, at: 0 }
    }

    /// true when `n` more bytes are there.
    fn has(&self, n: u64) -> bool {
        (self.at as u64).checked_add(n).is_some_and(|end| end <= self.buf.len() as u64)
    }

    fn bytes(&mut self, n: usize) -> Result<&'a [u8], DecodeError> {
        let end = self.at.checked_add(n).ok_or(DecodeError::Truncated)?;
        let s = self.buf.get(self.at..end).ok_or(DecodeError::Truncated)?;
        self.at = end;
        Ok(s)
    }

    fn u8(&mut self) -> Result<u8, DecodeError> {
        Ok(self.bytes(1)?[0])
    }

    fn u32(&mut self) -> Result<u32, DecodeError> {
        let b = self.bytes(4)?;
        Ok(u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }

    fn f32(&mut self) -> Result<f32, DecodeError> {
        Ok(f32::from_bits(self.u32()?))
    }

    fn u32s(&mut self, n: usize) -> Result<Vec<u32>, DecodeError> {
        let len = n.checked_mul(4).ok_or(DecodeError::Truncated)?;
        Ok(self.bytes(len)?.chunks_exact(4).map(|c| u32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect())
    }

    fn f32s(&mut self, n: usize) -> Result<Vec<f32>, DecodeError> {
        Ok(self.u32s(n)?.into_iter().map(f32::from_bits).collect())
    }

    /// `n` data bytes followed by their zero padding up to a multiple of 4; a non-zero padding byte is `bad-reserved`.
    /// The caller has checked `has(pad4(n))`.
    fn padded(&mut self, n: usize) -> Result<&'a [u8], DecodeError> {
        let data = self.bytes(n)?;
        let pad = (pad4(n as u64) - n as u64) as usize;
        if self.bytes(pad)?.iter().any(|b| *b != 0) {
            return Err(DecodeError::BadReserved);
        }
        Ok(data)
    }
}

// ---- PWC2 ------------------------------------------------------------------------------------------------------------

/// One tick's world changes (`WorldChangeBatch`); transforms are 16 f32 per entry, column-major.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct WorldBatch {
    pub revision: u32,
    pub create_handles: Vec<u32>,
    pub create_entity_ids: Vec<u32>,
    pub create_meshes: Vec<u32>,
    pub create_materials: Vec<u32>,
    pub create_parts: Vec<u32>,
    pub create_bounds_radii: Vec<f32>,
    pub create_transforms: Vec<f32>,
    pub transform_handles: Vec<u32>,
    pub transform_transforms: Vec<f32>,
    pub destroy_handles: Vec<u32>,
}

/// PWC2: header of six u32 (magic, revision, creates, transforms, destroys, zero), then the ten sections in order.
/// Refusals in the order of `decodeBatch`: truncated, bad-magic, bad-reserved, bad-length.
pub fn decode_world(buf: &[u8]) -> Result<WorldBatch, DecodeError> {
    if (buf.len() as u64) < BATCH_HEADER {
        return Err(DecodeError::Truncated);
    }
    let mut r = Reader::new(buf);
    if r.u32()? != BATCH_MAGIC {
        return Err(DecodeError::BadMagic);
    }
    let revision = r.u32()?;
    let c = r.u32()? as u64;
    let t = r.u32()? as u64;
    let d = r.u32()? as u64;
    if r.u32()? != 0 {
        return Err(DecodeError::BadReserved);
    }
    let size = BATCH_HEADER + c * (6 * 4 + 64) + t * (4 + 64) + d * 4;
    if size != buf.len() as u64 {
        return Err(DecodeError::BadLength);
    }
    // The exact length matched, so every count fits in usize and every section below is in bounds.
    let (c, t, d) = (c as usize, t as usize, d as usize);
    Ok(WorldBatch {
        revision,
        create_handles: r.u32s(c)?,
        create_entity_ids: r.u32s(c)?,
        create_meshes: r.u32s(c)?,
        create_materials: r.u32s(c)?,
        create_parts: r.u32s(c)?,
        create_bounds_radii: r.f32s(c)?,
        create_transforms: r.f32s(c * 16)?,
        transform_handles: r.u32s(t)?,
        transform_transforms: r.f32s(t * 16)?,
        destroy_handles: r.u32s(d)?,
    })
}

// ---- PRS2 ------------------------------------------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Layout {
    Pms1,
    Terrain,
}

impl Layout {
    /// Bytes per vertex.
    pub const fn stride(self) -> usize {
        match self {
            Layout::Pms1 => 24,
            Layout::Terrain => 20,
        }
    }

    pub const fn name(self) -> &'static str {
        match self {
            Layout::Pms1 => "pms1",
            Layout::Terrain => "terrain",
        }
    }
}

/// The four texture targets, in `TEXTURE_TARGETS` order (wire code = index + 1).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Target {
    Bc7,
    Astc4x4,
    Etc2,
    Rgba8,
}

impl Target {
    pub const ALL: [Target; 4] = [Target::Bc7, Target::Astc4x4, Target::Etc2, Target::Rgba8];

    pub const fn name(self) -> &'static str {
        match self {
            Target::Bc7 => "bc7",
            Target::Astc4x4 => "astc4x4",
            Target::Etc2 => "etc2",
            Target::Rgba8 => "rgba8",
        }
    }

    /// A 4 x 4 block format of 16 bytes a block.
    pub const fn block(self) -> bool {
        !matches!(self, Target::Rgba8)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Mesh,
    Material,
    Texture,
}

impl Kind {
    pub const fn name(self) -> &'static str {
        match self {
            Kind::Mesh => "mesh",
            Kind::Material => "material",
            Kind::Texture => "texture",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Wrap {
    Repeat,
    Clamp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VertexColor {
    None,
    Tint,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NormalSpace {
    Tangent,
    World,
    None,
}

/// One LOD of a mesh: its indices as they arrived (u16 or u32 little-endian, `index_count` of them) and its parts as
/// first, count pairs.
#[derive(Debug, Clone, PartialEq)]
pub struct Lod<'a> {
    pub index_bytes: &'a [u8],
    pub index_count: u32,
    pub parts: Vec<u32>,
}

impl Lod<'_> {
    /// Index `j` of this LOD (`wide` is the mesh's index width of 32), or None past the end.
    pub fn index(&self, wide: bool, j: usize) -> Option<u32> {
        if wide {
            let b = self.index_bytes.get(j.checked_mul(4)?..j.checked_mul(4)?.checked_add(4)?)?;
            Some(u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
        } else {
            let b = self.index_bytes.get(j.checked_mul(2)?..j.checked_mul(2)?.checked_add(2)?)?;
            Some(u32::from(u16::from_le_bytes([b[0], b[1]])))
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct MeshCommand<'a> {
    pub id: u32,
    pub layout: Layout,
    pub vertices: &'a [u8],
    /// positionOffset x3, positionScale x3, uvOffset x2, uvScale x2.
    pub decode: [f32; 10],
    /// 32-bit indices (else 16-bit), the same in every LOD.
    pub wide: bool,
    pub lods: Vec<Lod<'a>>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct TextureCommand<'a> {
    pub id: u32,
    pub target: Target,
    pub srgb: bool,
    pub width: u32,
    pub height: u32,
    /// Level 0 first.
    pub levels: Vec<&'a [u8]>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct MaterialCommand {
    pub id: u32,
    pub base_color: [u8; 4],
    /// Texture ids in `ROLE_NAMES` order, 0 for none.
    pub textures: [u32; ROLES],
    /// scale x, y, offset x, y.
    pub uv: [f32; 4],
    pub wrap: Wrap,
    pub vertex_color: VertexColor,
    pub normal_space: NormalSpace,
}

#[derive(Debug, Clone, PartialEq)]
pub enum ResourceCommand<'a> {
    CreateMesh(MeshCommand<'a>),
    CreateTexture(TextureCommand<'a>),
    CreateMaterial(MaterialCommand),
    Release { kind: Kind, id: u32 },
}

impl ResourceCommand<'_> {
    pub fn id(&self) -> u32 {
        match self {
            ResourceCommand::CreateMesh(c) => c.id,
            ResourceCommand::CreateTexture(c) => c.id,
            ResourceCommand::CreateMaterial(c) => c.id,
            ResourceCommand::Release { id, .. } => *id,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct ResourceBatch<'a> {
    pub seq: u32,
    pub commands: Vec<ResourceCommand<'a>>,
}

const OP_MESH: u32 = 1;
const OP_MATERIAL: u32 = 2;
const OP_RELEASE: u32 = 3;
const OP_TEXTURE: u32 = 4;

/// PRS2 (see `encodeResources`): header of three u32 (magic, seq, command count), then per command u32 op and u32 id
/// and the op's body, every section 4-byte aligned with zero padding. Refusals in the order of `decodeResources`.
pub fn decode_resources(buf: &[u8]) -> Result<ResourceBatch<'_>, DecodeError> {
    if buf.len() < RESOURCES_HEADER {
        return Err(DecodeError::Truncated);
    }
    let mut r = Reader::new(buf);
    if r.u32()? != RESOURCES_MAGIC {
        return Err(DecodeError::BadMagic);
    }
    let seq = r.u32()?;
    let count = r.u32()?;
    let mut commands = Vec::new();
    for _ in 0..count {
        if !r.has(8) {
            return Err(DecodeError::Truncated);
        }
        let op = r.u32()?;
        let id = r.u32()?;
        let command = match op {
            OP_MESH => ResourceCommand::CreateMesh(mesh(&mut r, id)?),
            OP_MATERIAL => ResourceCommand::CreateMaterial(material(&mut r, id)?),
            OP_RELEASE => {
                if !r.has(4) {
                    return Err(DecodeError::Truncated);
                }
                let kind = match r.u32()? {
                    1 => Kind::Mesh,
                    2 => Kind::Material,
                    3 => Kind::Texture,
                    _ => return Err(DecodeError::BadKind),
                };
                ResourceCommand::Release { kind, id }
            }
            OP_TEXTURE => ResourceCommand::CreateTexture(texture(&mut r, id)?),
            _ => return Err(DecodeError::BadOp),
        };
        commands.push(command);
    }
    if r.at != buf.len() {
        return Err(DecodeError::BadLength);
    }
    Ok(ResourceBatch { seq, commands })
}

fn mesh<'a>(r: &mut Reader<'a>, id: u32) -> Result<MeshCommand<'a>, DecodeError> {
    if !r.has(MESH_FIXED as u64) {
        return Err(DecodeError::Truncated);
    }
    let layout = r.u32()?;
    let vertex_bytes = r.u32()?;
    let width = r.u32()?;
    let lod_count = r.u32()?;
    let layout = match layout {
        1 => Layout::Pms1,
        2 => Layout::Terrain,
        _ => return Err(DecodeError::BadLayout),
    };
    let wide = match width {
        16 => false,
        32 => true,
        _ => return Err(DecodeError::BadIndexWidth),
    };
    let mut decode = [0.0f32; 10];
    for d in &mut decode {
        *d = r.f32()?;
    }
    if !r.has(pad4(u64::from(vertex_bytes))) {
        return Err(DecodeError::Truncated);
    }
    let vertices = r.padded(vertex_bytes as usize)?;
    let mut lods = Vec::new();
    for _ in 0..lod_count {
        if !r.has(8) {
            return Err(DecodeError::Truncated);
        }
        let index_count = r.u32()?;
        let part_count = r.u32()?;
        if !r.has(u64::from(part_count) * 8) {
            return Err(DecodeError::Truncated);
        }
        let parts = r.u32s(part_count as usize * 2)?;
        let index_bytes = u64::from(index_count) * if wide { 4 } else { 2 };
        if !r.has(pad4(index_bytes)) {
            return Err(DecodeError::Truncated);
        }
        let index_bytes = r.padded(index_bytes as usize)?;
        lods.push(Lod { index_bytes, index_count, parts });
    }
    Ok(MeshCommand { id, layout, vertices, decode, wide, lods })
}

fn material(r: &mut Reader<'_>, id: u32) -> Result<MaterialCommand, DecodeError> {
    if !r.has(MATERIAL_BYTES as u64) {
        return Err(DecodeError::Truncated);
    }
    let base_color = [r.u8()?, r.u8()?, r.u8()?, r.u8()?];
    let mut textures = [0u32; ROLES];
    for t in &mut textures {
        *t = r.u32()?;
    }
    let uv = [r.f32()?, r.f32()?, r.f32()?, r.f32()?];
    let (wrap, vertex_color, normal_space, reserved) = (r.u8()?, r.u8()?, r.u8()?, r.u8()?);
    let wrap = match wrap {
        0 => Some(Wrap::Repeat),
        1 => Some(Wrap::Clamp),
        _ => None,
    };
    let vertex_color = match vertex_color {
        0 => Some(VertexColor::None),
        1 => Some(VertexColor::Tint),
        _ => None,
    };
    let normal_space = match normal_space {
        0 => Some(NormalSpace::Tangent),
        1 => Some(NormalSpace::World),
        2 => Some(NormalSpace::None),
        _ => None,
    };
    let (Some(wrap), Some(vertex_color), Some(normal_space)) = (wrap, vertex_color, normal_space) else {
        return Err(DecodeError::BadEnum);
    };
    if reserved != 0 {
        return Err(DecodeError::BadReserved);
    }
    Ok(MaterialCommand { id, base_color, textures, uv, wrap, vertex_color, normal_space })
}

fn texture<'a>(r: &mut Reader<'a>, id: u32) -> Result<TextureCommand<'a>, DecodeError> {
    if !r.has(20) {
        return Err(DecodeError::Truncated);
    }
    let target = r.u32()?;
    let srgb = r.u32()?;
    let width = r.u32()?;
    let height = r.u32()?;
    let level_count = r.u32()?;
    let target = match target {
        1..=4 => Target::ALL[(target - 1) as usize],
        _ => return Err(DecodeError::BadTarget),
    };
    if srgb > 1 {
        return Err(DecodeError::BadEnum);
    }
    // Each level takes at least its 4-byte length, so a count the buffer cannot hold is refused before any loop.
    if !r.has(u64::from(level_count) * 4) {
        return Err(DecodeError::Truncated);
    }
    let mut levels = Vec::new();
    for _ in 0..level_count {
        if !r.has(4) {
            return Err(DecodeError::Truncated);
        }
        let length = r.u32()?;
        if !r.has(pad4(u64::from(length))) {
            return Err(DecodeError::Truncated);
        }
        levels.push(r.padded(length as usize)?);
    }
    Ok(TextureCommand { id, target, srgb: srgb == 1, width, height, levels })
}

// ---- PFR2 ------------------------------------------------------------------------------------------------------------

/// A frame request (`FrameRequest`). `draw` is the locked list (handles and the LOD of each) when present;
/// `debug_role` is the role's index in `ROLE_NAMES`.
#[derive(Debug, Clone, PartialEq)]
pub struct Frame {
    pub frame: u32,
    pub tick: u32,
    pub alpha: f32,
    pub reset_history: bool,
    pub width: u32,
    pub height: u32,
    pub view: [f32; 16],
    pub projection: [f32; 16],
    pub draw: Option<DrawList>,
    pub debug_role: Option<usize>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct DrawList {
    pub handles: Vec<u32>,
    pub lods: Vec<u8>,
}

fn mat(r: &mut Reader<'_>) -> Result<[f32; 16], DecodeError> {
    let mut m = [0.0f32; 16];
    for v in &mut m {
        *v = r.f32()?;
    }
    Ok(m)
}

/// PFR2: u32 magic, frame, tick; f32 alpha; u32 flags (bit 0 reset, bit 1 draw list, bits 2..4 the debug role, 0 for
/// none), width, height; view and projection (16 f32 each); then, when flagged, u32 count, handles (u32 each), lods
/// (u8 each) padded with zeros to a multiple of 4. Refusals in the order of `decodeFrame`.
pub fn decode_frame(buf: &[u8]) -> Result<Frame, DecodeError> {
    if buf.len() < FRAME_FIXED {
        return Err(DecodeError::Truncated);
    }
    let mut r = Reader::new(buf);
    if r.u32()? != FRAME_MAGIC {
        return Err(DecodeError::BadMagic);
    }
    let frame = r.u32()?;
    let tick = r.u32()?;
    let alpha = r.f32()?;
    let flags = r.u32()?;
    let role = (flags & ROLE_MASK) >> ROLE_SHIFT;
    if flags & !KNOWN_FLAGS != 0 || role as usize > ROLES {
        return Err(DecodeError::BadFlags);
    }
    let width = r.u32()?;
    let height = r.u32()?;
    let view = mat(&mut r)?;
    let projection = mat(&mut r)?;
    let mut out = Frame {
        frame,
        tick,
        alpha,
        reset_history: flags & FLAG_RESET != 0,
        width,
        height,
        view,
        projection,
        draw: None,
        debug_role: if role == 0 { None } else { Some(role as usize - 1) },
    };
    if flags & FLAG_DRAW != 0 {
        if buf.len() < FRAME_FIXED + 4 {
            return Err(DecodeError::Truncated);
        }
        let n = u64::from(r.u32()?);
        let total = FRAME_FIXED as u64 + 4 + n * 4 + pad4(n);
        if total > buf.len() as u64 {
            return Err(DecodeError::Truncated);
        }
        if total != buf.len() as u64 {
            return Err(DecodeError::BadLength);
        }
        let n = n as usize;
        let handles = r.u32s(n)?;
        let lods = r.padded(n)?.to_vec();
        out.draw = Some(DrawList { handles, lods });
    } else if buf.len() != FRAME_FIXED {
        return Err(DecodeError::BadLength);
    }
    Ok(out)
}
