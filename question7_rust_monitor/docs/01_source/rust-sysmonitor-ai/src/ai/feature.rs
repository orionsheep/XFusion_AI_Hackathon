use crate::event::SystemEvent;

#[derive(Debug, Clone)]
pub struct EventFeatures {
    pub source: String,
    pub metric_count: usize,
}

pub fn extract_features(event: &SystemEvent) -> EventFeatures {
    EventFeatures {
        source: event.source.clone(),
        metric_count: event.metrics.len(),
    }
}
