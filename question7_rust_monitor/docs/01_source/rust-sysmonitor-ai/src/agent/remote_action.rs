use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RemoteActionPolicy {
    pub allow_remote_execute: bool,
    pub dry_run_only: bool,
}

impl RemoteActionPolicy {
    pub fn rejects_real_execute(&self) -> bool {
        !self.allow_remote_execute || self.dry_run_only
    }
}
