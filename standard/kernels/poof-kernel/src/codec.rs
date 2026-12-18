//! Decoders of the three little-endian binary layouts of `@pof-std/engine-render3d` (`changes.ts`, `resources.ts`,
//! `frame.ts`). Every read is checked and every size is computed in u64, so no input can panic or overflow: a bad
//! buffer is an `Err`, never an abort of the WebAssembly instance. The results are owned copies.
//!
//! Byte order: the TypeScript encoders copy their array sections in host byte order, and every supported host is
//! little-endian (they throw on a big-endian one); this decoder reads every field as little-endian explicitly.
//! Each layout fails closed on meaning too: a non-zero reserved word, an unknown frame flag, an unknown resource op
//! and an unknown release kind each have their own error.

use std::fmt;

pub const BATCH_MAGIC: u32 = 0x3143_5750; // 'P','W','C','1'
pub const RESOURCES_MAGIC: u32 = 0x3153_5250; // 'P','R','S','1'
pub const FRAME_MAGIC: u32 = 0x3152_4650; // 'P','F','R','1'
/// The boundary version this kernel was built for: `BOUNDARY_VERSION` of `@pof-std/engine-render3d`.
pub const BOUNDARY_VERSION: u32 = 1;

const BATCH_HEADER: u64 = 24;
const RESOURCES_HEADER: usize = 12;
const FRAME_FIXED: usize = 28 + 128;
const FLAG_RESET: u32 = 1;
const FLAG_DRAW: u32 = 2;
const KNOWN_FLAGS: u32 = FLAG_RESET | FLAG_DRAW;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DecodeError {
    BadMagic,
    Truncated,
    BadLength,
    BadReserved,
    BadFlags,
    BadOp,
    BadKind,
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
        })
    }
}

/// A checked little-endian reader over a byte slice.
struct Reader<'a> {
    buf: &'a [u8],
    at: usize,
}

impl<'a> Reader<'a> {
    fn new(buf: &'a [u8], at: usize) -> Self {
        Reader { buf, at }
    }

    fn bytes(&mut self, n: usize) -> Result<&'a [u8], DecodeError> {
        let end = self.at.checked_add(n).ok_or(DecodeError::Truncated)?;
        let s = self.buf.get(self.at..end).ok_or(DecodeError::Truncated)?;
        self.at = end;
        Ok(s)
    }

    fn quad(&mut self) -> Result<[u8; 4], DecodeError> {
        <[u8; 4]>::try_from(self.bytes(4)?).map_err(|_| DecodeError::Truncated)
    }

    fn u32(&mut self) -> Result<u32, DecodeError> {
        Ok(u32::from_le_bytes(self.quad()?))
    }

    fn u32s(&mut self, n: usize) -> Result<Vec<u32>, DecodeError> {
        let len = n.checked_mul(4).ok_or(DecodeError::Truncated)?;
        // chunks_exact(4) yields only 4-byte chunks, so the conversion cannot fail.
        Ok(self.bytes(len)?.chunks_exact(4).map(|c| u32::from_le_bytes(<[u8; 4]>::try_from(c).unwrap_or_default())).collect())
    }

    fn f32s(&mut self, n: usize) -> Result<Vec<f32>, DecodeError> {
        let len = n.checked_mul(4).ok_or(DecodeError::Truncated)?;
        Ok(self.bytes(len)?.chunks_exact(4).map(|c| f32::from_le_bytes(<[u8; 4]>::try_from(c).unwrap_or_default())).collect())
    }
}

/// One tick's world changes (`WorldChangeBatch`); transforms are 16 f32 per entry, column-major.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct WorldBatch {
    pub revision: u32,
    pub create_handles: Vec<u32>,
    pub create_entity_ids: Vec<u32>,
    pub create_meshes: Vec<u32>,
    pub create_materials: Vec<u32>,
    pub create_bounds_radii: Vec<f32>,
    pub create_transforms: Vec<f32>,
    pub transform_handles: Vec<u32>,
    pub transform_transforms: Vec<f32>,
    pub destroy_handles: Vec<u32>,
}

/// Header of six u32 (magic, revision, creates, transforms, destroys, zero), then the nine sections in order.
pub fn decode_world(buf: &[u8]) -> Result<WorldBatch, DecodeError> {
    let mut r = Reader::new(buf, 0);
    if (buf.len() as u64) < BATCH_HEADER {
        return Err(DecodeError::Truncated);
    }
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
    let size = BATCH_HEADER + c * (5 * 4 + 64) + t * (4 + 64) + d * 4;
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
        create_bounds_radii: r.f32s(c)?,
        create_transforms: r.f32s(c * 16)?,
        transform_handles: r.u32s(t)?,
        transform_transforms: r.f32s(t * 16)?,
        destroy_handles: r.u32s(d)?,
    })
}

#[derive(Debug, Clone, PartialEq)]
pub enum ResourceCommand {
    /// Positions are xyz f32 triples.
    CreateMesh { id: u32, positions: Vec<f32>, indices: Vec<u32> },
    /// Base colour, 0..255 each.
    CreateMaterial { id: u32, color: [u8; 4] },
    /// `mesh` true for a mesh, false for a material.
    Release { mesh: bool, id: u32 },
}

#[derive(Debug, Clone, PartialEq)]
pub struct ResourceBatch {
    pub seq: u32,
    pub commands: Vec<ResourceCommand>,
}

/// Header of three u32 (magic, seq, count); per command u32 op and u32 id, then op 1 (mesh) u32 vertices, u32
/// indices, positions, indices; op 2 (material) four u8; op 3 (release) u32 kind (1 mesh, 2 material).
pub fn decode_resources(buf: &[u8]) -> Result<ResourceBatch, DecodeError> {
    if buf.len() < RESOURCES_HEADER {
        return Err(DecodeError::Truncated);
    }
    let mut r = Reader::new(buf, 0);
    if r.u32()? != RESOURCES_MAGIC {
        return Err(DecodeError::BadMagic);
    }
    let seq = r.u32()?;
    let count = r.u32()?;
    let mut commands = Vec::new();
    for _ in 0..count {
        if buf.len().saturating_sub(r.at) < 12 {
            return Err(DecodeError::Truncated);
        }
        let op = r.u32()?;
        let id = r.u32()?;
        match op {
            1 => {
                let v = r.u32()? as u64;
                let i = r.u32()? as u64;
                if (r.at as u64) + v * 12 + i * 4 > buf.len() as u64 {
                    return Err(DecodeError::Truncated);
                }
                let positions = r.f32s(v as usize * 3)?;
                let indices = r.u32s(i as usize)?;
                commands.push(ResourceCommand::CreateMesh { id, positions, indices });
            }
            2 => {
                commands.push(ResourceCommand::CreateMaterial { id, color: r.quad()? });
            }
            3 => {
                let kind = r.u32()?;
                if kind != 1 && kind != 2 {
                    return Err(DecodeError::BadKind);
                }
                commands.push(ResourceCommand::Release { mesh: kind == 1, id });
            }
            _ => return Err(DecodeError::BadOp),
        }
    }
    if r.at != buf.len() {
        return Err(DecodeError::BadLength);
    }
    Ok(ResourceBatch { seq, commands })
}

/// A frame request (`FrameRequest`). `draw` is the locked list's handles when present (lods are read and dropped:
/// this kernel has one level of detail).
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
    pub draw: Option<Vec<u32>>,
}

fn mat(r: &mut Reader<'_>) -> Result<[f32; 16], DecodeError> {
    <[f32; 16]>::try_from(r.f32s(16)?.as_slice()).map_err(|_| DecodeError::Truncated)
}

/// u32 magic, frame, tick; f32 alpha; u32 flags, width, height; view and projection (16 f32 each); then, when
/// flagged, u32 count, handles (u32 each), lods (u8 each) padded to a multiple of 4.
pub fn decode_frame(buf: &[u8]) -> Result<Frame, DecodeError> {
    if buf.len() < FRAME_FIXED {
        return Err(DecodeError::Truncated);
    }
    let mut r = Reader::new(buf, 0);
    if r.u32()? != FRAME_MAGIC {
        return Err(DecodeError::BadMagic);
    }
    let frame = r.u32()?;
    let tick = r.u32()?;
    let alpha = f32::from_bits(r.u32()?);
    let flags = r.u32()?;
    if flags & !KNOWN_FLAGS != 0 {
        return Err(DecodeError::BadFlags);
    }
    let width = r.u32()?;
    let height = r.u32()?;
    let view = mat(&mut r)?;
    let projection = mat(&mut r)?;
    let mut out = Frame { frame, tick, alpha, reset_history: flags & FLAG_RESET != 0, width, height, view, projection, draw: None };
    if flags & FLAG_DRAW != 0 {
        if buf.len() < FRAME_FIXED + 4 {
            return Err(DecodeError::Truncated);
        }
        let n = r.u32()? as u64;
        let total = FRAME_FIXED as u64 + 4 + n * 4 + ((n + 3) & !3);
        if total > buf.len() as u64 {
            return Err(DecodeError::Truncated);
        }
        if total != buf.len() as u64 {
            return Err(DecodeError::BadLength);
        }
        out.draw = Some(r.u32s(n as usize)?);
    } else if buf.len() != FRAME_FIXED {
        return Err(DecodeError::BadLength);
    }
    Ok(out)
}
