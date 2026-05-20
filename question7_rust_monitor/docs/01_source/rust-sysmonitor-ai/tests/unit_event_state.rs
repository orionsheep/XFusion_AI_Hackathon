use rust_sysmonitor_ai::event::{AlertState, ThresholdStateMachine, ThresholdTransition};

#[test]
fn threshold_state_machine_alarms_and_recovers() {
    let mut machine = ThresholdStateMachine::new();
    assert_eq!(machine.state(), AlertState::Normal);
    assert_eq!(machine.update(95.0, 90.0, 80.0), ThresholdTransition::Alarm);
    assert_eq!(machine.state(), AlertState::Alarmed);
    assert_eq!(
        machine.update(79.0, 90.0, 80.0),
        ThresholdTransition::Recovery
    );
    assert_eq!(machine.state(), AlertState::Normal);
}

#[test]
fn threshold_state_machine_keeps_normal_below_alarm() {
    let mut machine = ThresholdStateMachine::new();
    assert_eq!(machine.update(50.0, 90.0, 80.0), ThresholdTransition::None);
    assert_eq!(machine.state(), AlertState::Normal);
}

#[test]
fn threshold_state_machine_keeps_alarm_above_resume() {
    let mut machine = ThresholdStateMachine::new();
    assert_eq!(machine.update(95.0, 90.0, 80.0), ThresholdTransition::Alarm);
    assert_eq!(machine.update(85.0, 90.0, 80.0), ThresholdTransition::None);
    assert_eq!(machine.state(), AlertState::Alarmed);
}

#[test]
fn process_count_threshold_alarms_and_recovers() {
    let mut machine = ThresholdStateMachine::new();
    assert_eq!(
        machine.update(4096.0, 4096.0, 3500.0),
        ThresholdTransition::Alarm
    );
    assert_eq!(
        machine.update(3500.0, 4096.0, 3500.0),
        ThresholdTransition::Recovery
    );
}

#[test]
fn thread_count_threshold_alarms() {
    let mut machine = ThresholdStateMachine::new();
    assert_eq!(
        machine.update(8192.0, 8192.0, 7000.0),
        ThresholdTransition::Alarm
    );
}

#[test]
fn fd_usage_threshold_alarms() {
    let mut machine = ThresholdStateMachine::new();
    assert_eq!(machine.update(80.0, 80.0, 70.0), ThresholdTransition::Alarm);
}

#[test]
fn zombie_count_threshold_alarms_and_recovers() {
    let mut machine = ThresholdStateMachine::new();
    assert_eq!(machine.update(1.0, 1.0, 0.0), ThresholdTransition::Alarm);
    assert_eq!(machine.update(0.0, 1.0, 0.0), ThresholdTransition::Recovery);
}
