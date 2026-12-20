//! Poof's 3D trial kernel. `codec` decodes the three binary layouts of `@pof-std/engine-render3d`, `world` holds the
//! executor rules (world batches, resource batches, the draw plan), `textures` the level rules; all three build and
//! test natively. `render` (wgpu) and the wasm-bindgen surface below exist only for `wasm32`.

pub mod codec;
pub mod textures;
pub mod world;

#[cfg(target_arch = "wasm32")]
mod readback;
#[cfg(target_arch = "wasm32")]
mod render;

#[cfg(target_arch = "wasm32")]
pub use bindings::{boundary, Kernel};

/// `s` as a JSON string literal.
pub fn json_string(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// JSON of the boundary this kernel was built for: its version and the three magics. The adapter compares them at
/// init, so a kernel left over from an older format is refused instead of silently drawing nothing.
pub fn boundary_json() -> String {
    format!(
        "{{\"version\":{},\"batchMagic\":{},\"resourcesMagic\":{},\"frameMagic\":{}}}",
        codec::BOUNDARY_VERSION,
        codec::BATCH_MAGIC,
        codec::RESOURCES_MAGIC,
        codec::FRAME_MAGIC
    )
}

#[cfg(target_arch = "wasm32")]
mod bindings {
    use std::cell::RefCell;
    use std::rc::Rc;

    use wasm_bindgen::prelude::*;

    use crate::codec::{decode_frame, decode_resources, decode_world};
    use crate::render::Gpu;

    /// The boundary this kernel was built for (see `boundary_json`).
    #[wasm_bindgen]
    pub fn boundary() -> String {
        crate::boundary_json()
    }

    /// The executor behind the TypeScript adapter. Every method that takes bytes decodes them with checked reads.
    #[wasm_bindgen]
    pub struct Kernel {
        gpu: Rc<RefCell<Option<Gpu>>>,
    }

    #[wasm_bindgen]
    impl Kernel {
        /// Err is the string `api-unavailable: <detail>` or `init-failed: <detail>`. `capacity` bounds the live instances.
        /// `max_instance_bytes` lowers the instance buffer limit below the device's (0 keeps the device's; for tests).
        pub async fn create(canvas: JsValue, api: String, width: u32, height: u32, capacity: u32, max_instance_bytes: f64) -> Result<Kernel, JsValue> {
            std::panic::set_hook(Box::new(|p| web_sys::console::error_1(&JsValue::from_str(&format!("poof kernel panic: {p}")))));
            let gpu = Gpu::create(canvas, &api, width, height, capacity as usize, if max_instance_bytes.is_finite() && max_instance_bytes >= 1.0 { max_instance_bytes as u64 } else { 0 }).await.map_err(|e| JsValue::from_str(&e))?;
            Ok(Kernel { gpu: Rc::new(RefCell::new(Some(gpu))) })
        }

        /// JSON of ExecutorInfo, with the texture targets the device was granted and its largest texture side.
        pub fn info(&self) -> String {
            self.gpu.borrow().as_ref().map(|g| g.info_json()).unwrap_or_else(|| "{}".to_string())
        }

        /// Resolves to the new seq. Rejects with `failed: <detail>`: a buffer that does not decode, a broken rule of the
        /// kernel's own ledger (the adapter checks the same rules first), a GPU error, or a loss. The batch's objects are created inside error scopes and committed only when both come back clean, so a
        /// rejection means nothing changed. A promise (not an `async fn`) so no borrow of the kernel spans the wait.
        /// wasm-bindgen copies `bytes` into WebAssembly memory once (`lastBatchCopyBytes` in stats); the decoder borrows
        /// from that copy and the GPU objects are created from it before this call returns. What the uploads copy inside
        /// WebAssembly memory on the way is `lastBatchStagedBytes` (see `Gpu::staged_bytes`).
        pub fn apply_resources(&mut self, bytes: &[u8]) -> js_sys::Promise {
            let staged = match self.gpu.borrow_mut().as_mut() {
                None => Err("failed: the kernel was released".to_string()),
                Some(g) => {
                    // Both figures describe this batch from here on: a batch refused before any upload staged nothing.
                    g.copy_bytes = bytes.len() as u64;
                    g.staged_bytes = 0;
                    match decode_resources(bytes) {
                        Err(e) => Err(format!("failed: resource batch does not decode: {e}")),
                        Ok(b) => g.stage_resources(&b),
                    }
                }
            };
            let gpu = self.gpu.clone();
            wasm_bindgen_futures::future_to_promise(async move {
                let (staged, scopes) = staged.map_err(|e| JsValue::from_str(&e))?;
                let (validation, oom) = scopes.await;
                let mut cell = gpu.borrow_mut();
                let Some(g) = cell.as_mut() else {
                    staged.destroy();
                    return Err(JsValue::from_str("failed: the kernel was released while the batch was being created"));
                };
                if let Some(l) = g.lost() {
                    g.abort_resources(staged);
                    return Err(JsValue::from_str(&format!("failed: the {} device is lost: {l}", g.api)));
                }
                if let Some(e) = validation.or(oom) {
                    g.abort_resources(staged);
                    return Err(JsValue::from_str(&format!("failed: a GPU error while creating the batch's buffers: {e}")));
                }
                Ok(JsValue::from(g.commit_resources(staged)))
            })
        }

        /// Ok(revision). Err is `<reason>:<index>`; a buffer that does not decode is `decode-<reason>:0`.
        pub fn apply_world(&mut self, bytes: &[u8]) -> Result<u32, JsValue> {
            let mut g = self.gpu.borrow_mut();
            let Some(g) = g.as_mut() else { return Err(JsValue::from_str("released:0")) };
            let b = decode_world(bytes).map_err(|e| JsValue::from_str(&format!("decode-{e}:0")))?;
            g.world.apply(&b).map_err(|r| JsValue::from_str(&r.to_string()))
        }

        /// Ok(true) when a frame was presented, Ok(false) when it was not (the reason is in stats().lastRenderError).
        /// A frame that does not decode is an error, `decode: <reason>`, never a plain false.
        pub fn render(&mut self, frame: &[u8]) -> Result<bool, JsValue> {
            let f = decode_frame(frame).map_err(|e| JsValue::from_str(&format!("decode: {e}")))?;
            let mut g = self.gpu.borrow_mut();
            let Some(g) = g.as_mut() else { return Err(JsValue::from_str("released: the kernel was released")) };
            Ok(g.render(&f))
        }

        /// Resolves to colour (w*h*4), then ids (w*h*4, u32 LE), then depth (w*h*4, f32 LE); rejects with a reason,
        /// never with fabricated data. A promise (not an `async fn`) so no borrow of the kernel spans the wait.
        pub fn capture(&mut self, frame: &[u8]) -> js_sys::Promise {
            let decoded = decode_frame(frame);
            let begun = match (self.gpu.borrow_mut().as_mut(), decoded) {
                (Some(g), Ok(f)) => g.begin_capture(&f),
                (None, _) => Err("capture failed: the kernel was released".to_string()),
                (_, Err(e)) => Err(format!("capture failed: frame does not decode: {e}")),
            };
            wasm_bindgen_futures::future_to_promise(async move {
                let readback = begun.map_err(|e| JsValue::from_str(&e))?;
                let bytes = readback.finish().await.map_err(|e| JsValue::from_str(&e))?;
                Ok(js_sys::Uint8Array::from(bytes.as_slice()).into())
            })
        }

        /// JSON of ExecutorStats (without wasmMemory, which the adapter reads from the instance's memory).
        pub fn stats(&self) -> String {
            self.gpu.borrow().as_ref().map(|g| g.stats_json()).unwrap_or_else(|| "{}".to_string())
        }

        /// true once the device or context has been lost; it stays true until the kernel is released.
        pub fn is_lost(&self) -> bool {
            self.gpu.borrow().as_ref().is_none_or(|g| g.lost().is_some())
        }

        /// Loses the device on purpose (WebGPU `device.destroy()`, WebGL2 `WEBGL_lose_context`); `is_lost` is true after.
        pub fn force_loss(&mut self) {
            if let Some(g) = self.gpu.borrow_mut().as_mut() {
                g.force_loss();
            }
        }

        /// Destroys every GPU object and the device (and loses a WebGL2 context). The adapter calls `free()` after it.
        pub fn release(&mut self) {
            if let Some(mut g) = self.gpu.borrow_mut().take() {
                g.release();
            }
        }
    }
}
