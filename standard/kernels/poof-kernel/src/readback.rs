//! A submitted capture's readback (WebAssembly only): waits for the buffer to map, polling the device and yielding
//! to the event loop between polls, then copies colour, ids and depth out with the row padding dropped. It never
//! returns data from a lost device, a failed map or a copy that raised a GPU error.

use std::sync::{Arc, Mutex};

use wasm_bindgen::{JsCast, JsValue};

use crate::render::{device_lost, row_bytes_of};

/// Polls of a pending readback before a capture gives up (each waits one timer tick).
const MAP_POLLS: u32 = 2000;

/// Resolves after one timer tick (`setTimeout(resolve, ms)` on the global), so a readback poll loop yields.
async fn tick(ms: i32) {
    let promise = js_sys::Promise::new(&mut |resolve, _reject| {
        let set_timeout = js_sys::Reflect::get(&js_sys::global(), &JsValue::from_str("setTimeout"))
            .ok()
            .and_then(|f| f.dyn_into::<js_sys::Function>().ok());
        match set_timeout {
            Some(f) => {
                let _ = f.call2(&JsValue::UNDEFINED, &resolve, &JsValue::from(ms));
            }
            None => {
                let _ = resolve.call0(&JsValue::UNDEFINED);
            }
        }
    });
    let _ = wasm_bindgen_futures::JsFuture::from(promise).await;
}

pub(crate) type ScopeFuture = std::pin::Pin<Box<dyn std::future::Future<Output = (Option<wgpu::Error>, Option<wgpu::Error>)>>>;

/// A submitted capture whose buffer is still to be mapped. Holds no borrow of the kernel across the wait.
pub struct Readback {
    pub(crate) device: wgpu::Device,
    pub(crate) buffer: wgpu::Buffer,
    pub(crate) width: u32,
    pub(crate) height: u32,
    pub(crate) scopes: ScopeFuture,
    pub(crate) lost: Arc<Mutex<Option<String>>>,
    pub(crate) api: &'static str,
}

impl Readback {
    /// Waits for the copy, then returns colour, ids and depth (each width * height * 4 bytes, row 0 the top row).
    /// Never returns data from a lost device or a failed copy.
    pub async fn finish(mut self) -> Result<Vec<u8>, String> {
        let result = self.read().await;
        self.buffer.destroy();
        match (result, device_lost(&self.device, &self.lost)) {
            (_, Some(l)) => Err(format!("capture failed: the {} device is lost: {l}", self.api)),
            (r, None) => r,
        }
    }

    async fn read(&mut self) -> Result<Vec<u8>, String> {
        let done: Arc<Mutex<Option<Result<(), String>>>> = Arc::new(Mutex::new(None));
        let signal = done.clone();
        self.buffer.map_async(wgpu::MapMode::Read, .., move |r| {
            if let Ok(mut d) = signal.lock() {
                *d = Some(r.map_err(|e| e.to_string()));
            }
        });
        let mut polls = 0;
        loop {
            let _ = self.device.poll(wgpu::PollType::Poll);
            let state = done.lock().ok().and_then(|d| d.clone());
            if let Some(r) = state {
                r.map_err(|e| format!("capture failed: map_async: {e}"))?;
                break;
            }
            if let Some(l) = device_lost(&self.device, &self.lost) {
                return Err(format!("capture failed: the {} device was lost while mapping: {l}", self.api));
            }
            polls += 1;
            if polls > MAP_POLLS {
                return Err("capture failed: the readback was never mapped".to_string());
            }
            tick(1).await;
        }
        // The scopes were popped at submit; their futures resolve once the GPU has reported.
        let (validation, oom) = (&mut self.scopes).await;
        if let Some(e) = validation.or(oom) {
            return Err(format!("capture failed: {e}"));
        }
        let view = self.buffer.get_mapped_range(..).map_err(|e| format!("capture failed: get_mapped_range: {e}"))?;
        let (w, h) = (self.width as usize, self.height as usize);
        let row_bytes = row_bytes_of(self.width) as usize;
        let section = row_bytes * h;
        let mut out = vec![0u8; w * h * 4 * 3];
        for k in 0..3 {
            for y in 0..h {
                let at = section * k + y * row_bytes;
                let to = w * h * 4 * k + y * w * 4;
                let (Some(src), Some(dst)) = (view.get(at..at + w * 4), out.get_mut(to..to + w * 4)) else {
                    return Err("capture failed: the readback is shorter than its targets".to_string());
                };
                dst.copy_from_slice(src);
            }
        }
        drop(view);
        self.buffer.unmap();
        Ok(out)
    }
}
