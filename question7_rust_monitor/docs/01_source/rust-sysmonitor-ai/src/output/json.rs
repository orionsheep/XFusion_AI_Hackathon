use serde::Serialize;

use crate::error::Result;
use crate::event::SystemEvent;

pub fn print_json<T: Serialize + ?Sized>(value: &T) -> Result<()> {
    let rendered = serde_json::to_string_pretty(value)?;
    println!("{rendered}");
    Ok(())
}

pub fn print_events_json(events: &[SystemEvent]) -> Result<()> {
    print_json(events)
}
