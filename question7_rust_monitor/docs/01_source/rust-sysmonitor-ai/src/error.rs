use thiserror::Error;

pub type Result<T> = std::result::Result<T, MonitorError>;

#[derive(Debug, Error)]
pub enum MonitorError {
    #[error("configuration error: {0}")]
    ConfigError(String),
    #[error("io error: {0}")]
    IoError(#[from] std::io::Error),
    #[error("toml parse error: {0}")]
    TomlParseError(#[from] toml::de::Error),
    #[error("json error: {0}")]
    JsonError(#[from] serde_json::Error),
    #[error("collector error: {0}")]
    CollectorError(String),
    #[error("runtime error: {0}")]
    RuntimeError(String),
    #[error("ai error: {0}")]
    AiError(String),
    #[error("remediation error: {0}")]
    RemediationError(String),
    #[error("invalid argument: {0}")]
    InvalidArgument(String),
}
