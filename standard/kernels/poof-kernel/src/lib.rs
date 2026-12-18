//! Poof's 3D trial kernel. `codec` decodes the three binary layouts of `@pof-std/engine-render3d`, `world` holds the
//! executor rules (world batches, resource batches, the draw plan); both build and test natively. `render` (wgpu)
//! and the wasm-bindgen surface below exist only for `wasm32`.

pub mod codec;
pub mod world;

#[cfg(target_arch = "wasm32")]
mod readback;
#[cfg(target_arch = "wasm32")]
mod render;

#[cfg(target_arch = "wasm32")]
pub use bindings::Kernel;

#[cfg(target_arch = "wasm32")]
mod bindings {
    use std::cell::RefCell;
    use std::rc::Rc;

    use wasm_bindgen::prelude::*;

    use crate::codec::{decode_frame, decode_resources, decode_world};
    use crate::render::{Gpu, FEATURES};

    /// The maximum number of live instances, as in the TypeScript executors.
    const CAPACITY: usize = 16384;

    fn json_string(s: &str) -> String {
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

    /// The executor behind the TypeScript adapter. Every method that takes bytes decodes them with checked reads.
    #[wasm_bindgen]
    pub struct Kernel {
        gpu: Rc<RefCell<Option<Gpu>>>,
    }

    #[wasm_bindgen]
    impl Kernel {
        /// Err is the string `api-unavailable: <detail>` or `init-failed: <detail>`.
        pub async fn create(canvas: JsValue, api: String, width: u32, height: u32) -> Result<Kernel, JsValue> {
            std::panic::set_hook(Box::new(|p| web_sys::console::error_1(&JsValue::from_str(&format!("poof kernel panic: {p}")))));
            let gpu = Gpu::create(canvas, &api, width, height, CAPACITY).await.map_err(|e| JsValue::from_str(&e))?;
            Ok(Kernel { gpu: Rc::new(RefCell::new(Some(gpu))) })
        }

        /// JSON of ExecutorInfo.
        pub fn info(&self) -> String {
            let g = self.gpu.borrow();
            let Some(g) = g.as_ref() else { return "{}".to_string() };
            let mut features: Vec<String> = FEATURES.iter().map(|f| json_string(f)).collect();
            features.push(json_string(&format!("wgpu-backend:{}", g.backend)));
            format!(
                "{{\"executor\":\"wgpu\",\"api\":{},\"adapter\":{},\"features\":[{}]}}",
                json_string(g.api),
                json_string(&g.adapter),
                features.join(",")
            )
        }

        /// Ok(seq). Err is `<reason>: <detail>`, reason one of seq-gap, unknown-id, failed.
        pub fn apply_resources(&mut self, bytes: &[u8]) -> Result<u32, JsValue> {
            let mut g = self.gpu.borrow_mut();
            let Some(g) = g.as_mut() else { return Err(JsValue::from_str("failed: the kernel was released")) };
            let b = decode_resources(bytes).map_err(|e| JsValue::from_str(&format!("failed: resource batch does not decode: {e}")))?;
            g.apply_resources(&b).map_err(|e| JsValue::from_str(&e))
        }

        /// Ok(revision). Err is `<reason>:<index>`; a buffer that does not decode is `decode-<reason>:0`.
        pub fn apply_world(&mut self, bytes: &[u8]) -> Result<u32, JsValue> {
            let mut g = self.gpu.borrow_mut();
            let Some(g) = g.as_mut() else { return Err(JsValue::from_str("released:0")) };
            let b = decode_world(bytes).map_err(|e| JsValue::from_str(&format!("decode-{e}:0")))?;
            g.world.apply(&b).map_err(|r| JsValue::from_str(&r.to_string()))
        }

        pub fn render(&mut self, frame: &[u8]) -> bool {
            let mut g = self.gpu.borrow_mut();
            match (g.as_mut(), decode_frame(frame)) {
                (Some(g), Ok(f)) => g.render(&f),
                _ => false,
            }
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

        /// JSON of ExecutorStats.
        pub fn stats(&self) -> String {
            self.gpu.borrow().as_ref().map(|g| g.stats_json()).unwrap_or_else(|| "{}".to_string())
        }

        /// Destroys every GPU object and the device. The adapter calls `free()` after it.
        pub fn release(&mut self) {
            if let Some(mut g) = self.gpu.borrow_mut().take() {
                g.release();
            }
        }
    }
}
