use crate::error::{MonitorError, Result};

pub fn init_logging() -> Result<()> {
    tracing_subscriber::fmt()
        .with_level(true)
        .with_target(true)
        .try_init()
        .map_err(|err| {
            MonitorError::RuntimeError(format!("failed to initialize logging: {err}"))
        })?;
    Ok(())
}
