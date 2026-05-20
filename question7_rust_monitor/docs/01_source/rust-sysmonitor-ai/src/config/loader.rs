use std::fs;
use std::path::Path;

use crate::config::AppConfig;
use crate::error::Result;

pub fn load_config(path: &Path) -> Result<AppConfig> {
    let content = fs::read_to_string(path)?;
    let config = toml::from_str(&content)?;
    Ok(config)
}
