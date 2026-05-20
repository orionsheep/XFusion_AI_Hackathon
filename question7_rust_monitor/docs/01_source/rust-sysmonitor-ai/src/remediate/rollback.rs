use serde::{Deserialize, Serialize};

use crate::event::SystemEvent;
use crate::remediate::action::RemediationPlan;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct VerificationResult {
    pub verified: bool,
    pub status: String,
    pub evidence: Vec<String>,
    pub next_steps: Vec<String>,
}

pub fn verify_after_action(event: &SystemEvent, plan: &RemediationPlan) -> VerificationResult {
    VerificationResult {
        verified: false,
        status: "verification_deferred".to_string(),
        evidence: vec![
            format!("event_id={}", event.id),
            format!("plan_id={}", plan.plan_id),
            "dry-run mode cannot verify real recovery".to_string(),
        ],
        next_steps: vec![
            "If auto execution is enabled later, rerun the corresponding collector after action"
                .to_string(),
            "Compare the follow-up SystemEvent against the original evidence".to_string(),
            "Stage 5/6 will extend this verifier with controller and fleet context".to_string(),
        ],
    }
}
