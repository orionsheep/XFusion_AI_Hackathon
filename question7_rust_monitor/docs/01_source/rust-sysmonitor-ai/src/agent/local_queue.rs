use std::collections::VecDeque;

use crate::agent::EventEnvelope;

#[derive(Debug, Clone)]
pub struct LocalQueue {
    limit: usize,
    items: VecDeque<EventEnvelope>,
    dropped_count: u64,
}

impl LocalQueue {
    pub fn new(limit: usize) -> Self {
        Self {
            limit,
            items: VecDeque::new(),
            dropped_count: 0,
        }
    }

    pub fn push(&mut self, envelope: EventEnvelope) {
        if self.items.len() >= self.limit {
            let _ = self.items.pop_front();
            self.dropped_count = self.dropped_count.saturating_add(1);
        }
        self.items.push_back(envelope);
    }

    pub fn pop_front(&mut self) -> Option<EventEnvelope> {
        self.items.pop_front()
    }

    pub fn push_front(&mut self, envelope: EventEnvelope) {
        self.items.push_front(envelope);
        while self.items.len() > self.limit {
            let _ = self.items.pop_back();
            self.dropped_count = self.dropped_count.saturating_add(1);
        }
    }

    pub fn is_empty(&self) -> bool {
        self.items.is_empty()
    }

    pub fn len(&self) -> usize {
        self.items.len()
    }

    pub fn dropped_count(&self) -> u64 {
        self.dropped_count
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::event::SystemEvent;

    fn envelope(id: &str) -> EventEnvelope {
        EventEnvelope {
            host_id: "h1".to_string(),
            role: "test".to_string(),
            timestamp: 1,
            event: SystemEvent::info("test", id, "msg"),
            ai_report: None,
        }
    }

    #[test]
    fn local_queue_drops_oldest_when_full() {
        let mut queue = LocalQueue::new(2);
        queue.push(envelope("e1"));
        queue.push(envelope("e2"));
        queue.push(envelope("e3"));
        assert_eq!(queue.len(), 2);
        assert_eq!(queue.dropped_count(), 1);
        let first = queue.pop_front().expect("queued item");
        assert_eq!(first.event.event_type, "e2");
    }
}
