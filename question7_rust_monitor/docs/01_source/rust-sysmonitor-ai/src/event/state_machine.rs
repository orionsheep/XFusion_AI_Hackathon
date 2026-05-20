#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AlertState {
    Normal,
    Alarmed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ThresholdTransition {
    None,
    Alarm,
    Recovery,
}

#[derive(Debug, Clone)]
pub struct ThresholdStateMachine {
    state: AlertState,
}

impl ThresholdStateMachine {
    pub fn new() -> Self {
        Self {
            state: AlertState::Normal,
        }
    }

    pub fn state(&self) -> AlertState {
        self.state
    }

    pub fn update(&mut self, value: f64, alarm: f64, resume: f64) -> ThresholdTransition {
        match self.state {
            AlertState::Normal if value >= alarm => {
                self.state = AlertState::Alarmed;
                ThresholdTransition::Alarm
            }
            AlertState::Alarmed if value <= resume => {
                self.state = AlertState::Normal;
                ThresholdTransition::Recovery
            }
            _ => ThresholdTransition::None,
        }
    }
}

impl Default for ThresholdStateMachine {
    fn default() -> Self {
        Self::new()
    }
}
