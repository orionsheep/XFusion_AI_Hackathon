use crate::event::SystemEvent;

pub fn summarize_event(event: &SystemEvent) -> String {
    format!(
        "{}:{}:{:?}: {}",
        event.source, event.event_type, event.severity, event.message
    )
}
