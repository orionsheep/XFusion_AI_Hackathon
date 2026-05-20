use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use signal_hook::consts::signal::{SIGHUP, SIGINT, SIGTERM};
use signal_hook::flag;

use crate::error::Result;

#[derive(Clone)]
pub struct SignalFlags {
    shutdown: Arc<AtomicBool>,
    reload: Arc<AtomicBool>,
}

impl SignalFlags {
    pub fn should_shutdown(&self) -> bool {
        self.shutdown.load(Ordering::Relaxed)
    }

    pub fn reload_requested(&self) -> bool {
        self.reload.load(Ordering::Relaxed)
    }

    pub fn clear_reload(&self) {
        self.reload.store(false, Ordering::Relaxed);
    }
}

pub fn install_signal_handlers() -> Result<SignalFlags> {
    let shutdown = Arc::new(AtomicBool::new(false));
    let reload = Arc::new(AtomicBool::new(false));
    let _ = flag::register(SIGINT, Arc::clone(&shutdown))?;
    let _ = flag::register(SIGTERM, Arc::clone(&shutdown))?;
    let _ = flag::register(SIGHUP, Arc::clone(&reload))?;
    Ok(SignalFlags { shutdown, reload })
}
