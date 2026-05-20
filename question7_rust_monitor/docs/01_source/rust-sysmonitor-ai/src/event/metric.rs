use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct MetricSnapshot {
    pub name: String,
    pub value: f64,
    pub unit: String,
    pub labels: BTreeMap<String, String>,
    pub timestamp: u64,
}

impl MetricSnapshot {
    pub fn new(name: &str, value: f64, unit: &str, timestamp: u64) -> Self {
        Self {
            name: name.to_string(),
            value,
            unit: unit.to_string(),
            labels: BTreeMap::new(),
            timestamp,
        }
    }
}
