//! The kernel's texture rules, the twins of `levelBytes` and the full-chain rule of `resources.ts` and of the level
//! copy layout of `engine-exec-poof/src/textures.ts`: level l of a texture is `max(1, side >> l)` on each side; its
//! bytes are 16 per 4 x 4 block on a block target (a partial block counts whole) and 4 per texel on `rgba8`. The wgpu
//! format and feature of each target live in `render.rs`, which is built for WebAssembly only; these rules build and
//! test natively.

use crate::codec::Target;

/// The sides of level `level`: each halves down to 1.
pub fn level_size(width: u32, height: u32, level: u32) -> (u32, u32) {
    let half = |s: u32| s.checked_shr(level).unwrap_or(0).max(1);
    (half(width), half(height))
}

/// Bytes of one level (`levelBytes`), in u64 and saturating, so no pair of u32 sides can overflow it (a saturated count
/// never equals a real level length).
pub fn level_bytes(target: Target, width: u32, height: u32, level: u32) -> u64 {
    let (w, h) = level_size(width, height, level);
    let (w, h) = (u64::from(w), u64::from(h));
    if target.block() {
        w.div_ceil(4).saturating_mul(h.div_ceil(4)).saturating_mul(16)
    } else {
        w.saturating_mul(h).saturating_mul(4)
    }
}

/// Levels in a full chain from `width` x `height` down to 1 x 1: `floor(log2(max side)) + 1` (1 for a side of 0).
pub fn full_chain(width: u32, height: u32) -> u32 {
    32 - width.max(height).max(1).leading_zeros()
}

/// How one level is written to the GPU: bytes per row of blocks (or texels on rgba8), rows of blocks (or texels), and
/// the copy size, which on a block target is the level's physical size in whole blocks, as WebGPU requires.
/// `bytes_per_row * rows` is exactly `level_bytes`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LevelCopy {
    pub bytes_per_row: u32,
    pub rows: u32,
    pub width: u32,
    pub height: u32,
}

pub fn level_copy(target: Target, width: u32, height: u32, level: u32) -> LevelCopy {
    let (w, h) = level_size(width, height, level);
    if !target.block() {
        return LevelCopy { bytes_per_row: w.saturating_mul(4), rows: h, width: w, height: h };
    }
    let (bx, by) = (w.div_ceil(4), h.div_ceil(4));
    LevelCopy { bytes_per_row: bx.saturating_mul(16), rows: by, width: bx.saturating_mul(4), height: by.saturating_mul(4) }
}
