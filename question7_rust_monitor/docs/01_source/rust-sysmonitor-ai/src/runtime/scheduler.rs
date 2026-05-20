use std::thread;
use std::time::{Duration, Instant};

use crate::runtime::signal::SignalFlags;

pub fn sleep_until_next_tick(duration: Duration, signals: &SignalFlags) {
    let start = Instant::now();
    while start.elapsed() < duration {
        if signals.should_shutdown() || signals.reload_requested() {
            break;
        }
        thread::sleep(Duration::from_millis(200));
    }
}
