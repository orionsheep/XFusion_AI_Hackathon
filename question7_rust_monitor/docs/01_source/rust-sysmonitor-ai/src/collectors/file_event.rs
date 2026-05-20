use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, Receiver, TryRecvError};

use notify::event::ModifyKind;
use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher, recommended_watcher};

use crate::collectors::Collector;
use crate::config::{FileWatchConfig, FileWatchPath};
use crate::error::Result;
use crate::event::alert::current_timestamp_secs;
use crate::event::{MetricSnapshot, Severity, SystemEvent};

#[derive(Debug, Clone)]
struct WatchRoot {
    path: PathBuf,
    allowed_events: HashSet<String>,
}

pub struct FileEventCollector {
    roots: Vec<WatchRoot>,
    receiver: Receiver<notify::Result<Event>>,
    _watcher: Option<RecommendedWatcher>,
    pending_events: Vec<SystemEvent>,
    ready_emitted: bool,
}

impl FileEventCollector {
    pub fn new(config: &FileWatchConfig) -> Self {
        let (sender, receiver) = mpsc::channel();
        let mut pending_events = Vec::new();
        let roots = config
            .paths
            .iter()
            .map(watch_root_from_config)
            .collect::<Vec<_>>();

        let mut watcher = match recommended_watcher(move |event| {
            let _send_result = sender.send(event);
        }) {
            Ok(watcher) => Some(watcher),
            Err(err) => {
                pending_events.push(file_watch_error_event(
                    "watcher initialization failed",
                    None,
                    &err.to_string(),
                ));
                None
            }
        };

        if let Some(active_watcher) = watcher.as_mut() {
            for root in &roots {
                if !root.path.exists() {
                    pending_events.push(file_watch_error_event(
                        "watch path does not exist",
                        Some(&root.path),
                        "path is not accessible at watcher startup",
                    ));
                    continue;
                }
                if let Err(err) = active_watcher.watch(&root.path, RecursiveMode::Recursive) {
                    pending_events.push(file_watch_error_event(
                        "watch path registration failed",
                        Some(&root.path),
                        &err.to_string(),
                    ));
                }
            }
        }

        Self {
            roots,
            receiver,
            _watcher: watcher,
            pending_events,
            ready_emitted: false,
        }
    }
}

impl Collector for FileEventCollector {
    fn name(&self) -> &'static str {
        "file_event"
    }

    fn collect(&mut self) -> Result<Vec<SystemEvent>> {
        let mut events = std::mem::take(&mut self.pending_events);

        loop {
            match self.receiver.try_recv() {
                Ok(Ok(event)) => events.extend(build_file_events(&self.roots, &event)),
                Ok(Err(err)) => events.push(file_watch_error_event(
                    "watcher event error",
                    None,
                    &err.to_string(),
                )),
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => {
                    events.push(file_watch_error_event(
                        "watcher channel disconnected",
                        None,
                        "notify event channel is closed",
                    ));
                    break;
                }
            }
        }

        if !self.ready_emitted {
            events.push(file_watch_ready_event(&self.roots));
            self.ready_emitted = true;
        }

        Ok(events)
    }
}

fn watch_root_from_config(path: &FileWatchPath) -> WatchRoot {
    WatchRoot {
        path: PathBuf::from(path.path.clone()),
        allowed_events: path
            .events
            .iter()
            .map(|event| event.trim().to_ascii_lowercase())
            .filter(|event| !event.is_empty())
            .collect(),
    }
}

fn build_file_events(roots: &[WatchRoot], event: &Event) -> Vec<SystemEvent> {
    let (event_type, event_key) = match file_event_type_for_kind(&event.kind) {
        Some(mapping) => mapping,
        None => return Vec::new(),
    };

    let mut events = Vec::new();
    for path in &event.paths {
        if let Some(root) = matching_root(roots, path) {
            if !root.allowed_events.contains(event_key) {
                continue;
            }
            events.push(file_event(event_type, event_key, &root.path, path));
        }
    }
    events
}

fn matching_root<'a>(roots: &'a [WatchRoot], path: &Path) -> Option<&'a WatchRoot> {
    roots.iter().find(|root| path.starts_with(&root.path))
}

pub fn file_event_type_for_kind(kind: &EventKind) -> Option<(&'static str, &'static str)> {
    match kind {
        EventKind::Create(_) => Some(("file_created", "create")),
        EventKind::Remove(_) => Some(("file_deleted", "delete")),
        EventKind::Modify(ModifyKind::Name(_)) => Some(("file_renamed", "rename")),
        EventKind::Modify(_) => Some(("file_modified", "modify")),
        _ => None,
    }
}

fn file_watch_ready_event(roots: &[WatchRoot]) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let evidence = if roots.is_empty() {
        vec!["no watch paths configured".to_string()]
    } else {
        roots
            .iter()
            .map(|root| {
                format!(
                    "watch_root={} events={}",
                    root.path.display(),
                    allowed_events_label(&root.allowed_events)
                )
            })
            .collect()
    };

    SystemEvent {
        id: format!("file_event-file_watch_ready-{timestamp}"),
        source: "file_event".to_string(),
        event_type: "file_watch_ready".to_string(),
        severity: Severity::Info,
        message: "File event watcher is ready".to_string(),
        metrics: vec![MetricSnapshot::new(
            "file.watch_count",
            roots.len() as f64,
            "count",
            timestamp,
        )],
        evidence,
        timestamp,
    }
}

fn file_event(event_type: &str, event_key: &str, root: &Path, path: &Path) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let mut labels = BTreeMap::new();
    labels.insert("watch_root".to_string(), root.display().to_string());
    labels.insert("path".to_string(), path.display().to_string());
    labels.insert("kind".to_string(), event_key.to_string());

    SystemEvent {
        id: format!(
            "file_event-{event_type}-{}-{timestamp}",
            sanitize_path_for_id(path)
        ),
        source: "file_event".to_string(),
        event_type: event_type.to_string(),
        severity: Severity::Warning,
        message: format!(
            "File event under watched path: {} ({event_key})",
            path.display()
        ),
        metrics: vec![MetricSnapshot {
            name: "file.event_count".to_string(),
            value: 1.0,
            unit: "count".to_string(),
            labels,
            timestamp,
        }],
        evidence: vec![
            format!("watch_root={}", root.display()),
            format!("event_kind={event_key}"),
            format!("path={}", path.display()),
        ],
        timestamp,
    }
}

fn file_watch_error_event(reason: &str, path: Option<&Path>, detail: &str) -> SystemEvent {
    let timestamp = current_timestamp_secs();
    let mut evidence = vec![reason.to_string(), detail.to_string()];
    if let Some(path) = path {
        evidence.push(format!("watch_root={}", path.display()));
    }

    SystemEvent {
        id: format!("file_event-file_watch_error-{timestamp}"),
        source: "file_event".to_string(),
        event_type: "file_watch_error".to_string(),
        severity: Severity::Warning,
        message: format!("File watcher error: {reason}"),
        metrics: Vec::new(),
        evidence,
        timestamp,
    }
}

fn allowed_events_label(events: &HashSet<String>) -> String {
    let mut values = events.iter().cloned().collect::<Vec<_>>();
    values.sort();
    values.join(",")
}

fn sanitize_path_for_id(path: &Path) -> String {
    path.display()
        .to_string()
        .chars()
        .map(|ch| if ch.is_ascii_alphanumeric() { ch } else { '_' })
        .collect()
}

#[cfg(test)]
mod tests {
    use notify::event::{CreateKind, DataChange, ModifyKind, RemoveKind, RenameMode};

    use super::*;
    use crate::config::FileWatchConfig;

    #[test]
    fn maps_file_event_kinds() {
        assert_eq!(
            file_event_type_for_kind(&EventKind::Create(CreateKind::File)),
            Some(("file_created", "create"))
        );
        assert_eq!(
            file_event_type_for_kind(&EventKind::Remove(RemoveKind::File)),
            Some(("file_deleted", "delete"))
        );
        assert_eq!(
            file_event_type_for_kind(&EventKind::Modify(ModifyKind::Data(DataChange::Content))),
            Some(("file_modified", "modify"))
        );
        assert_eq!(
            file_event_type_for_kind(&EventKind::Modify(ModifyKind::Name(RenameMode::Both))),
            Some(("file_renamed", "rename"))
        );
    }

    #[test]
    fn missing_watch_path_returns_error_event() {
        let mut collector = FileEventCollector::new(&FileWatchConfig {
            enabled: true,
            paths: vec![FileWatchPath {
                path: "/tmp/rust-sysmonitor-definitely-missing-stage3c".to_string(),
                events: vec!["create".to_string()],
            }],
        });
        let events = collector.collect().expect("collect file events");
        assert!(
            events
                .iter()
                .any(|event| event.event_type == "file_watch_error")
        );
    }

    #[test]
    fn once_file_event_does_not_block() {
        let mut collector = FileEventCollector::new(&FileWatchConfig {
            enabled: true,
            paths: Vec::new(),
        });
        let events = collector.collect().expect("collect file events");
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].event_type, "file_watch_ready");
    }
}
