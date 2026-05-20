use crate::ai::{TrendDirection, TrendSignal};
use crate::event::{MetricSnapshot, SystemEvent};

const SLOPE_THRESHOLD: f64 = 0.01;

pub fn summarize_trend(event: &SystemEvent) -> String {
    match analyze_trend(event, None) {
        Some(signal) => signal.prediction,
        None => "No metric is available for trend analysis".to_string(),
    }
}

pub fn analyze_trend(
    event: &SystemEvent,
    recent_events: Option<&[SystemEvent]>,
) -> Option<TrendSignal> {
    let metric_name = select_metric_name(event)?;
    if let Some(history) = recent_events {
        if let Some(signal) = analyze_history(&metric_name, history, event) {
            return Some(signal);
        }
    }

    let direction = direction_from_event_type(&event.event_type);
    let value = event
        .metrics
        .iter()
        .find(|metric| metric.name == metric_name)
        .map(|metric| metric.value);
    let value = match value {
        Some(value) => value,
        None => 0.0,
    };
    Some(TrendSignal {
        metric_name: metric_name.clone(),
        direction: direction.clone(),
        slope: 0.0,
        confidence: confidence_for_direction(&direction, false),
        prediction: prediction_for(&metric_name, &direction),
        evidence: vec![
            "not enough history is available; trend inferred from current event type".to_string(),
            format!("current metric {metric_name}={value:.2}"),
        ],
    })
}

fn analyze_history(
    metric_name: &str,
    history: &[SystemEvent],
    current_event: &SystemEvent,
) -> Option<TrendSignal> {
    let mut values = history
        .iter()
        .flat_map(|event| event.metrics.iter())
        .filter(|metric| metric.name == metric_name)
        .map(|metric| metric.value)
        .collect::<Vec<_>>();
    values.extend(
        current_event
            .metrics
            .iter()
            .filter(|metric| metric.name == metric_name)
            .map(|metric| metric.value),
    );
    if values.len() < 2 {
        return None;
    }

    let first = values[0];
    let last = values[values.len().saturating_sub(1)];
    let slope = last - first;
    let direction = if slope > SLOPE_THRESHOLD {
        TrendDirection::Rising
    } else if slope < -SLOPE_THRESHOLD {
        TrendDirection::Falling
    } else {
        TrendDirection::Stable
    };
    Some(TrendSignal {
        metric_name: metric_name.to_string(),
        direction: direction.clone(),
        slope,
        confidence: confidence_for_direction(&direction, true),
        prediction: prediction_for(metric_name, &direction),
        evidence: vec![
            format!("history points: {}", values.len()),
            format!("first value: {first:.2}"),
            format!("last value: {last:.2}"),
            format!("slope: {slope:.2}"),
        ],
    })
}

fn select_metric_name(event: &SystemEvent) -> Option<String> {
    let preferred = [
        "cpu.usage",
        "memory.avg_usage",
        "memory.usage",
        "disk.usage",
        "inode.usage",
        "fd.usage",
        "iodelay.busy_percent",
        "iodelay.await_approx_ms",
        "process.count",
        "thread.count",
        "zombie.count",
        "custom.exit_code",
    ];
    for name in preferred {
        if has_metric(event, name) {
            return Some(name.to_string());
        }
    }
    event.metrics.first().map(|metric| metric.name.clone())
}

fn has_metric(event: &SystemEvent, name: &str) -> bool {
    event.metrics.iter().any(|metric| metric.name == name)
}

pub fn direction_from_event_type(event_type: &str) -> TrendDirection {
    if event_type.contains("high") || event_type.contains("down") || event_type.contains("failed") {
        TrendDirection::Rising
    } else if event_type.contains("recovered") || event_type.contains("_up") {
        TrendDirection::Falling
    } else if event_type.contains("summary")
        || event_type.contains("ok")
        || event_type.contains("ready")
        || event_type.contains("usage")
    {
        TrendDirection::Stable
    } else {
        TrendDirection::Unknown
    }
}

fn confidence_for_direction(direction: &TrendDirection, has_history: bool) -> f64 {
    match (direction, has_history) {
        (TrendDirection::Unknown, _) => 0.35,
        (_, true) => 0.8,
        _ => 0.55,
    }
}

fn prediction_for(metric_name: &str, direction: &TrendDirection) -> String {
    match (metric_name, direction) {
        ("cpu.usage", TrendDirection::Rising) => {
            "CPU usage is currently high and may continue to affect service latency.".to_string()
        }
        ("memory.usage" | "memory.avg_usage", TrendDirection::Rising) => {
            "Memory usage is rising; risk of OOM increases if trend continues.".to_string()
        }
        ("disk.usage", TrendDirection::Rising) => {
            "Disk usage is high; write failures may occur if no cleanup is performed.".to_string()
        }
        ("inode.usage", TrendDirection::Rising) => {
            "Inode usage is rising; file creation may fail if small-file growth continues."
                .to_string()
        }
        ("fd.usage", TrendDirection::Rising) => {
            "File descriptor usage is rising; connection or FD leak risk should be checked."
                .to_string()
        }
        ("iodelay.busy_percent" | "iodelay.await_approx_ms", TrendDirection::Rising) => {
            "I/O pressure is rising; disk latency may affect dependent services.".to_string()
        }
        (_, TrendDirection::Falling) => {
            "The event indicates recovery or decreasing risk, but follow-up metrics should confirm it."
                .to_string()
        }
        (_, TrendDirection::Stable) => {
            "The available metrics look stable in the current analysis window.".to_string()
        }
        _ => "No enough history is available; trend is inferred from current event type.".to_string(),
    }
}

#[allow(dead_code)]
fn _metric_value(metric: &MetricSnapshot) -> f64 {
    metric.value
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::event::{MetricSnapshot, SystemEvent};

    fn event(event_type: &str, value: Option<f64>) -> SystemEvent {
        let mut event = SystemEvent::info("cpu", event_type, "message");
        if let Some(value) = value {
            event.metrics = vec![MetricSnapshot::new("cpu.usage", value, "%", 1)];
        }
        event
    }

    #[test]
    fn single_event_rules_work() {
        assert_eq!(
            direction_from_event_type("cpu_usage_high"),
            TrendDirection::Rising
        );
        assert_eq!(
            direction_from_event_type("cpu_usage_recovered"),
            TrendDirection::Falling
        );
        assert_eq!(
            direction_from_event_type("process_summary"),
            TrendDirection::Stable
        );
    }

    #[test]
    fn no_metric_returns_none() {
        assert!(analyze_trend(&event("unknown_event", None), None).is_none());
    }

    #[test]
    fn history_detects_rising_falling_and_stable() {
        let rising = analyze_trend(
            &event("cpu_usage", Some(30.0)),
            Some(&[event("cpu_usage", Some(10.0))]),
        )
        .expect("trend");
        assert_eq!(rising.direction, TrendDirection::Rising);

        let falling = analyze_trend(
            &event("cpu_usage", Some(10.0)),
            Some(&[event("cpu_usage", Some(30.0))]),
        )
        .expect("trend");
        assert_eq!(falling.direction, TrendDirection::Falling);

        let stable = analyze_trend(
            &event("cpu_usage", Some(10.0)),
            Some(&[event("cpu_usage", Some(10.0))]),
        )
        .expect("trend");
        assert_eq!(stable.direction, TrendDirection::Stable);
    }
}
